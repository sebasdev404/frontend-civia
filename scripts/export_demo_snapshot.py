"""Export one publishable, read-only cut of the local Orden para Neiva data."""

import argparse
from collections import Counter, defaultdict
from datetime import datetime
import json
import os
from pathlib import Path
import re
import sys
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit


def main():
    frontend = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--backend', type=Path, default=frontend.parent / 'backend-civia')
    args = parser.parse_args()
    backend = args.backend.resolve(strict=True)
    sys.path.insert(0, str(backend))
    os.chdir(backend)

    from sqlalchemy import text
    from app.core.database import SessionLocal

    with SessionLocal() as db:
        db.execute(text('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY'))
        snapshot = export(db)

    # Keep the generated export outside public assets until it has been reviewed.
    destination = frontend.parent / 'demo-snapshot.review.json'
    temporary = destination.with_suffix('.tmp')
    with temporary.open('w', encoding='utf-8', newline='\n') as stream:
        stream.write('{\n')
        for index, (key, value) in enumerate(snapshot.items()):
            if index:
                stream.write(',\n')
            stream.write(f'  "{key}": ')
            if isinstance(value, list):
                stream.write('[\n')
                stream.write(',\n'.join('    ' + encode(row) for row in value))
                stream.write('\n  ]')
            else:
                stream.write(encode(value))
        stream.write('\n}\n')
    temporary.replace(destination)
    base = snapshot['overview']
    print(f"{len(snapshot['posts'])} publicaciones, {base['cases']['total']} expedientes, "
          f"{base['capture']['captured_comments']} comentarios capturados y "
          f"{base['territorial']['captured_mentions']} menciones territoriales.")
    print(f"{len(snapshot['opinion_rows'])} comentarios de Opinión Johan, {len(snapshot['citizens'])} contactos y "
          f"{len(snapshot['accounts'])} cuentas anonimizadas, {len(snapshot['news'])} noticias guardadas.")


def encode(value):
    return json.dumps(value, ensure_ascii=False, default=lambda stamp: stamp.isoformat(), separators=(',', ':'))


def pick(row, *keys):
    return {key: row[key] for key in keys if key in row}


PRIVATE = 'Texto reservado en la versión de demostración.'
CONTACT = re.compile(r'https?://\S+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|(?<!\w)(?:\+?\d[\s().-]*){7,}(?!\w)', re.I)


def public_text(value):
    return CONTACT.sub('[dato reservado]', value) if isinstance(value, str) else value


def public_link(value):
    if not value:
        return None
    try:
        link = urlsplit(value)
        if link.scheme == 'https' and link.hostname in {'facebook.com', 'www.facebook.com', 'm.facebook.com', 'instagram.com', 'www.instagram.com', 'fb.watch'}:
            query = urlencode([(key, target) for key, target in parse_qsl(link.query)
                               if key in {'story_fbid', 'id', 'v'} and target.isdecimal()])
            return urlunsplit(('https', link.hostname, link.path, query, ''))
    except ValueError:
        pass
    return None


def export(db):
    from app.models.citizen import Citizen
    from app.models.case_registration import CaseRegistration
    from app.models.case_workflow import CaseWorkflowEvent
    from app.models.meta_post import MetaPost
    from app.models.operations import AuditEvent, WebhookEvent
    from app.models.user import User
    from app.services import analytics, case_reads, conversation, meta_posts, news_monitor, publications, reaction_opinion, territorial_analysis
    from app.services.opinion_model import get_opinion_model, opinion_model_options
    from app.services.periods import LOCAL, local_date

    def stamp(value):
        day = local_date(value)
        if not day:
            return None
        if isinstance(value, str):
            try:
                value = datetime.fromisoformat(value.replace('Z', '+00:00'))
            except ValueError:
                return day.isoformat()
        if isinstance(value, datetime):
            return (value if value.tzinfo else value.replace(tzinfo=LOCAL)).isoformat()
        return day.isoformat()

    aliases = {}
    comment_ids = {}

    def person(name):
        if not name or str(name).strip().casefold() in {'perfil protegido', 'usuario de facebook'}:
            return 'Perfil protegido'
        key = str(name).strip().casefold()
        return aliases.setdefault(key, f'Participante {len(aliases) + 1:04d}')

    def comment_id(post_id, identity):
        if not identity:
            return None
        return comment_ids.setdefault((post_id, str(identity)), f'comentario-{len(comment_ids) + 1}')

    # Use the same services that feed the platform. No synchronization or model calls.
    base = analytics.overview(db)
    base['scope'] = 'Corte estático del histórico de Orden para Neiva. Los datos personales se reservan para la demo.'
    stored_posts = db.query(MetaPost).order_by(MetaPost.created_time.desc(), MetaPost.id.desc()).all()
    known_posts = {row.id: row for row in stored_posts}
    post_data = meta_posts.list_posts(db, limit=len(stored_posts) or 1)['items']
    available = {}
    term_days = defaultdict(Counter)
    allowed_terms = {item['term'] for item in base['capture']['top_terms']}
    for post in stored_posts:
        try:
            raw = json.loads(post.raw_comments_json) if post.raw_comments_json and post.raw_comments_json.strip() else None
        except ValueError:
            raw = False
        available[post.id] = 'available' if isinstance(raw, list) else 'missing' if raw is None else 'unreadable'
        for record in publications.parse_rows(post.raw_comments_json):
            content = record['content']
            if isinstance(content, str):
                day = local_date(record.get('created_time') or record.get('time'))
                terms = set(re.findall(r'\b[a-záéíóúñ]{5,}\b', content.casefold())) & allowed_terms
                for term in terms:
                    term_days[str(day or '')][term] += len(re.findall(rf'\b{re.escape(term)}\b', content.casefold()))

    for post in post_data:
        stored = known_posts[post['id']]
        post.pop('metrics_detail', None)
        post.update(title=public_text(post['title']), message=public_text(stored.message),
                    published_at=stamp(post['published_at']) or '', capture_date=stamp(stored.created_time or stored.published_at),
                    capture_status=available[stored.id], permalink_url=public_link(post['permalink_url']),
                    cover_image=None, thumbnail_url=None)

    opinion, opinion_posts = conversation.build_rows(db, conversation.facebook_posts(db))
    for row in opinion_posts:
        row['title'] = public_text(row['title'])
    raw_cases = case_reads.list_case_summaries(db, limit=base['cases']['stored'] or 1, include_duplicates=True)['items']
    case_aliases = {row['id']: f'EXP-{index:04d}' for index, row in enumerate(raw_cases, 1)}
    cases = []
    for row in raw_cases:
        cases.append({**pick(row, 'priority', 'category', 'sentiment', 'status', 'media_type', 'assigned_department',
                             'priority_action', 'comments_count', 'post_id', 'source_status', 'provenance_status'),
                      'id': case_aliases[row['id']], 'source': analytics.channel(row['source']), 'author': person(row['author']),
                      'title': row['category'] or 'Sin clasificar', 'content': PRIVATE, 'location': 'Reservada', 'date_time': stamp(row['date_time']) or '',
                      'image_url': None, 'thumbnail_url': None, 'media_available': False, 'institutional_radicado': None,
                      'assigned_to': None, 'comment_url': None, 'post_title': public_text(row['post_title']),
                      'post_message': public_text(row['post_message']), 'post_permalink_url': public_link(row['post_permalink_url']),
                      'comment_id': comment_id(row['post_id'], row['comment_id']), 'duplicate_of': case_aliases.get(row['duplicate_of']),
                      'impact_if_solved': None, 'impact_if_ignored': None, 'workflow_revision': 'corte',
                      'registrations': [], 'workflow_events': []})

    cases_by_id = {item['id']: item for item in cases}
    events = db.query(CaseWorkflowEvent.case_id, CaseWorkflowEvent.event_type, CaseWorkflowEvent.created_at)
    for index, (case_id, event_type, created) in enumerate(events.order_by(CaseWorkflowEvent.created_at.desc()), 1):
        if alias := case_aliases.get(case_id):
            cases_by_id[alias]['workflow_events'].append({'id': f'evento-{index}', 'event_type': event_type,
                'created_at': stamp(created), 'actor_id': 'equipo', 'actor_name': 'Equipo de atención', 'note': PRIVATE})

    registrations = db.query(CaseRegistration.case_id, CaseRegistration.issued_on, CaseRegistration.created_at, CaseRegistration.cancelled_at)
    for index, (case_id, issued, created, cancelled) in enumerate(registrations.order_by(CaseRegistration.created_at.desc()), 1):
        if alias := case_aliases.get(case_id):
            cases_by_id[alias]['registrations'].append({'id': f'registro-{index}', 'number': 'Reservado', 'institution': 'Reservada',
                'issued_on': stamp(issued), 'created_at': stamp(created), 'status': 'cancelled' if cancelled else 'active',
                'evidence_reference': '', 'reason': PRIVATE})

    def project_comment(row):
        return {**pick(row, 'post_id', 'audience', 'context_source', 'stance', 'emotion', 'topic', 'narrative', 'narrative_label',
                       'confidence', 'needs_review', 'status', 'content_kind', 'review_reason'),
                'id': comment_id(row['post_id'], row['id']), 'post_title': public_text(row['post_title']),
                'post_url': public_link(row['post_url']), 'permalink_url': None,
                'author': 'Página de Johan' if row['audience'] == 'page' else person(row['author']),
                'content': row['content'] if row['content_kind'] in {'emoji_only', 'symbols_only'} else PRIVATE,
                'time': stamp(row['time']), 'parent': None, 'target': 'Reservado', 'explanation': PRIVATE}

    # Captured totals count every unique Meta ID per post, including rows with no text.
    opinions_by_id = {(row['post_id'], row['id']): project_comment(row) for row in opinion}
    captured = []
    for post in stored_posts:
        for row in publications.parse_rows(post.raw_comments_json):
            key = (post.id, row['id'])
            captured.append({'post_id': post.id, 'id': comment_id(*key), 'time': stamp(row.get('created_time') or row.get('time')),
                             'author': opinions_by_id[key]['author'] if key in opinions_by_id else person(row.get('author')),
                             'likes_count': row.get('likes_count')})

    contacts = []
    for index, contact in enumerate(db.query(Citizen).order_by(Citizen.created_at.desc(), Citizen.id), 1):
        contacts.append({'id': f'contacto-{index}', 'name': person(contact.name), 'has_phone': bool(contact.phone),
                         'handle': '', 'phone': None, 'neighborhood': '', 'zone': '', 'notes': '',
                         'total_reports': contact.total_reports or 0, 'followers_count': contact.followers_count or 0,
                         'following_count': contact.following_count or 0, 'account_created_at': contact.account_created_at or '',
                         'user_type': contact.user_type or 'Sin clasificar', 'bot_probability': contact.bot_probability or 0,
                         'channel': contact.channel or '', 'sentiment_tendency': contact.sentiment_tendency or '',
                         'contact_origin': contact.contact_origin or '', 'origin_observation': '', 'has_source_data': False})

    accounts = [{'id': f'cuenta-{index}', 'full_name': f'Cuenta {index:02d}', 'email': f'cuenta-{index}@orden-neiva.example',
                 'role': role, 'is_active': active, 'created_at': stamp(created), 'account_revision': 'corte'}
                for index, (role, active, created) in enumerate(db.query(User.role, User.is_active, User.created_at)
                                                               .order_by(User.created_at, User.id), 1)]

    map_report = territorial_analysis.report(db, unlocated_limit=len(captured) or 1)
    for item in [*map_report['items'], *map_report['unlocated']]:
        post_id = item.pop('source_post_id')
        item['source_comment_id'] = comment_id(post_id, item['source_comment_id'])
        item.update(case_id=case_aliases.get(item['case_id']), date_time=stamp(item['date_time']),
                    title=public_text(known_posts[post_id].title), description=PRIVATE, source_url=public_link(known_posts[post_id].permalink_url))
        item['post_title'] = public_text(item['post_title'])

    reactions = reaction_opinion.overview(db, limit=len(stored_posts))['items']
    for row in reactions:
        row.update(title=public_text(row['title']), source_url=public_link(row['source_url']), published_at=stamp(row['published_at']))
        row['review'] = {**pick(row['review'], 'mapping', 'revision'), 'reason': '', 'reviewed_by': None}

    sources = publications.sources(db)
    news_sources = news_monitor.list_sources(db)
    for source in [*sources, *news_sources]:
        source.update(url=public_link(source['url']) or '', detail=None)
    stored_news = news_monitor.feed(db, limit=sum(source['posts_count'] for source in news_sources), order='recent')
    for row in stored_news['items']:
        row.update(title=public_text(row['title']), message=public_text(row['message']),
                   url=public_link(row['url']), cover_image=None, published_at=stamp(row['published_at']))
        if row['analysis']:
            row['analysis'].update(summary=public_text(row['analysis']['summary']), reason=PRIVATE)

    assert len(captured) == base['capture']['captured_comments'], 'El corte de comentarios difiere de Indicadores'
    assert len(cases) == base['cases']['stored'], 'El corte de expedientes está incompleto'
    assert len(map_report['items']) == base['territorial']['captured_mentions'], 'El corte territorial difiere de Indicadores'
    model = get_opinion_model(db)
    audit = [{'id': f'auditoria-{index}', 'created_at': stamp(created), 'action': action,
              'actor_name': 'Cuenta reservada', 'target_id': None, 'details': {}}
             for index, (created, action) in enumerate(db.query(AuditEvent.created_at, AuditEvent.action)
                                                       .order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc()), 1)]
    webhooks = [{'id': f'evento-meta-{index}', 'status': status, 'attempts': attempts, 'error': None,
                 'received_at': stamp(received), 'processed_at': stamp(processed)}
                for index, (status, attempts, received, processed) in enumerate(db.query(WebhookEvent.status, WebhookEvent.attempts,
                    WebhookEvent.received_at, WebhookEvent.processed_at).order_by(WebhookEvent.received_at.desc()), 1)]
    return {'overview': base, 'posts': post_data, 'captured': captured, 'term_days': term_days,
            'opinion_rows': list(opinions_by_id.values()), 'opinion_posts': opinion_posts, 'cases': cases,
            'citizens': contacts, 'accounts': accounts, 'map': map_report, 'reactions': reactions,
            'sources': sources, 'news_sources': news_sources, 'news': stored_news['items'], 'news_model': stored_news['model'],
            'model': model, 'models': opinion_model_options(model), 'audit': audit, 'webhooks': webhooks}


if __name__ == '__main__':
    main()
