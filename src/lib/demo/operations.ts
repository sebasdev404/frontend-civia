import type { CaseConsolidation, CaseCorrection } from '@/lib/api/client';
import { data, DEMO_NAME, type DemoCase } from './data';
import { addAudit, detailForCase, type DemoState } from './store';
import { counts, limit, matches, offset, selected } from './reports';

export function json(value: unknown, status = 200) {
  return Response.json(value, { status });
}
export const missing = () => json({ detail: 'El registro no existe en el corte de la demo.' }, 404);

export function page<T>(rows: T[], p: URLSearchParams, pageSize = 24, offsetKey = 'offset') {
  const start = offset(p, offsetKey), size = limit(p, pageSize);
  return { items: rows.slice(start, start + size), total: rows.length, offset: start, limit: size, has_more: rows.length > start + size };
}

export function listCases(state: DemoState, p: URLSearchParams) {
  const rows = state.cases.filter(row => (p.get('include_duplicates') === 'true' || !row.duplicate_of)
    && selected(p.get('priority'), row.priority) && selected(p.get('category'), row.category)
    && selected(p.get('source'), row.source) && selected(p.get('status'), row.status)
    && selected(p.get('department'), row.assigned_department) && selected(p.get('provenance'), row.provenance_status)
    && (p.get('priority_only') !== 'true' || row.priority_action) && matches(p.get('search'), row.id, row.title, row.content, row.author, row.location));
  const result = page(rows, p, 50, 'skip');
  return p.get('paginated') === 'true' ? result : result.items;
}

export function caseAction(state: DemoState, item: DemoCase, action: string, body: Record<string, string>) {
  const now = new Date().toISOString();
  const note = body.note || body.reason || body.resolution_note || 'Acción registrada en el entorno de demostración.';
  const eventByAction: Record<string, string> = { 'no-request': 'no_request', reopen: 'reopened', registration: 'registration',
    'registration/cancel': 'registration_cancelled', dispatch: 'assigned', notes: 'note', resolve: 'resolved',
    'priority-action': 'priority_action', 'public-response': 'public_response' };
  switch (action) {
    case 'no-request': item.status = 'No requiere gestión'; break;
    case 'reopen': item.status = 'Pendiente'; item.resolution_note = undefined; item.resolved_by = undefined; break;
    case 'dispatch': item.status = 'En Gestión'; item.assigned_department = body.assigned_department; item.assigned_to = body.assigned_to; break;
    case 'resolve': item.status = 'Resuelto'; item.resolution_note = body.resolution_note; item.resolved_by = DEMO_NAME; break;
    case 'public-response': item.public_response = body.public_response; break;
    case 'priority-action': item.priority_action = String(body.priority_action) === 'true'; break;
    case 'registration':
      item.institutional_radicado = body.number;
      item.registrations.unshift({ id: crypto.randomUUID(), number: body.number, institution: body.institution, issued_on: body.issued_on,
        evidence_reference: body.evidence_reference, reason: body.reason, status: 'active', created_at: now });
      break;
    case 'registration/cancel':
      item.institutional_radicado = null;
      item.registrations = item.registrations.map(row => ({ ...row, status: 'cancelled' }));
      break;
    case 'notes': break;
    default: return missing();
  }
  item.workflow_revision = crypto.randomUUID();
  item.workflow_events.unshift({ id: crypto.randomUUID(), event_type: eventByAction[action], actor_id: 'demo-admin', actor_name: DEMO_NAME,
    created_at: now, note, evidence_reference: body.evidence_reference });
  addAudit(state, 'case_' + eventByAction[action], item.id, { accion: note });
  return json(detailForCase(state, item));
}

export function triage(state: DemoState) {
  const assigned = new Set([...state.cases.flatMap(item => item.comment_id ? [item.comment_id] : []), ...Object.values(state.links).flat()]);
  return data.allComments.filter(row => !assigned.has(row.id) && row.audience !== 'page' && row.content_kind !== 'emoji_only' && row.content_kind !== 'symbols_only')
    .slice(0, 50).map(row => ({ id: row.id, post_id: row.post_id, comment_id: row.id,
      author: row.author, source: data.postById.get(row.post_id)?.post.source ?? 'Facebook', postTitle: row.post_title, content: row.content,
      post_url: null, comment_url: null, author_is_protected: false, detectedIntent: 'Por revisar', detectedLocation: 'No determinada',
      referenceStreet: 'Sin ubicación confirmada', detectedCategory: row.topic, detectedTopic: row.topic, detectedProblem: row.content,
      aiConfidence: null, requiresFollowup: false, possibleCaseMatch: null, metaDirectContactAllowed: false, dateTime: row.time }));
}

export function consolidateTriage(state: DemoState, body: { comments?: { post_id: string; comment_id: string }[]; target_case_id?: string; title?: string }) {
  const rows = (body.comments ?? []).flatMap(ref => (data.postById.get(ref.post_id)?.comments ?? []).filter(row => row.id === ref.comment_id));
  if (!rows.length) return json({ detail: 'Selecciona al menos un comentario del corte.' }, 422);
  let target = state.cases.find(row => row.id === body.target_case_id);
  if (!target && body.target_case_id) return missing();
  const created = !target;
  if (!target) {
    const first = rows[0];
    target = { ...structuredClone(data.cases[0]), id: `DEMO-${crypto.randomUUID().slice(0, 8)}`, title: body.title || first.post_title,
      content: first.content, author: first.author, category: first.topic, status: 'Pendiente', priority: 'Media', location: 'Por confirmar',
      post_id: first.post_id, post_title: first.post_title, post_message: null, comment_id: first.id, comments_count: 0,
      workflow_events: [], date_time: first.time ?? new Date().toISOString() };
    state.cases.unshift(target);
  }
  const linked = new Set(state.links[target.id] ?? []);
  const previous = linked.size;
  for (const row of rows) linked.add(row.id);
  state.links[target.id] = [...linked];
  target.comments_count = new Set([...linked, target.comment_id]).size;
  return json({ case_id: target.id, status: target.status, created, linked: linked.size - previous, already_linked: rows.length - linked.size + previous,
    comments_count: target.comments_count });
}

function comparisonRecord(item: DemoCase) {
  return { id: item.id, title: item.title, content: item.content, author: item.author, internal_notes: item.internal_notes ?? null,
    status: item.status, priority: item.priority, category: item.category, location: item.location, comment_id: item.comment_id, post_id: item.post_id };
}

export function revisions(state: DemoState, family: string, parts: string[], body: Record<string, string>) {
  const [first, second, third] = parts;
  const now = new Date().toISOString();
  if (family === 'case-corrections') {
    if (first === 'case') {
      const item = state.cases.find(row => row.id === second);
      if (!item) return missing();
      return json({ case: comparisonRecord(item), test_note: null, blockers: [], revision: item.workflow_revision,
        history: state.corrections.filter(row => row.case_id === item.id), source: { post_title: item.post_title, post_message: item.post_message,
          post_url: item.post_permalink_url, comment: { content: item.content } } });
    }
    if (second === 'undo') {
      const item = state.corrections.find(row => row.id === first);
      if (!item) return missing();
      Object.assign(item, { undone_at: now, undone_by: DEMO_NAME, undo_reason: body.reason });
      const target = state.cases.find(row => row.id === item.case_id);
      if (target) { target.provenance_status = null; target.provenance_reason = null; }
      return json(item);
    }
    const target = state.cases.find(row => row.id === body.case_id);
    if (!target) return missing();
    const disposition = body.disposition === 'general_opinion' ? 'general_opinion' : 'needs_review';
    const item: CaseCorrection = { id: crypto.randomUUID(), case_id: target.id, disposition, reason: body.reason, created_by: DEMO_NAME,
      created_at: now, undone_at: null, undone_by: null, undo_reason: null };
    state.corrections.unshift(item);
    target.provenance_status = disposition === 'needs_review' ? 'needs_review' : null;
    target.provenance_reason = body.reason;
    return json(item);
  }
  if (first === 'case') return json(state.consolidations.filter(item => [item.primary_case_id, item.duplicate_case_id].includes(second)));
  if (first === 'compare') {
    const primary = state.cases.find(row => row.id === second);
    const duplicate = state.cases.find(row => row.id === third);
    if (!primary || !duplicate) return missing();
    const compared = [primary, duplicate];
    return json({ cases: compared.map(comparisonRecord), differences: primary.location === duplicate.location ? [] : ['La referencia territorial difiere.'],
      attention_case_ids: compared.filter(item => item.status === 'En Gestión').map(item => item.id), blockers: [], revision: primary.workflow_revision,
      source: { post_id: primary.post_id, comment_id: primary.comment_id, post_title: primary.post_title, post_message: primary.post_message,
        post_url: primary.post_permalink_url, comment: { content: primary.content } } });
  }
  if (second === 'undo') {
    const item = state.consolidations.find(row => row.id === first);
    if (!item) return missing();
    Object.assign(item, { undone_at: now, undone_by: DEMO_NAME, undo_reason: body.reason });
    const target = state.cases.find(row => row.id === item.duplicate_case_id);
    if (target) { target.duplicate_of = null; target.provenance_status = null; }
    return json(item);
  }
  const target = state.cases.find(row => row.id === body.duplicate_case_id);
  if (!target || body.primary_case_id === target.id) return missing();
  const item: CaseConsolidation = { id: crypto.randomUUID(), primary_case_id: body.primary_case_id, duplicate_case_id: target.id,
    reason: body.reason, created_by: DEMO_NAME, created_at: now, undone_at: null, undone_by: null, undo_reason: null };
  state.consolidations.unshift(item);
  target.duplicate_of = body.primary_case_id;
  target.provenance_status = 'consolidated';
  return json(item);
}

export function listCitizens(state: DemoState, p: URLSearchParams) {
  const followerFilter = p.get('followers_filter');
  const ageFilter = p.get('account_age_filter');
  const rows = state.citizens.filter(row => selected(p.get('user_type'), row.user_type)
    && (followerFilter !== 'under_50' || row.followers_count < 50)
    && (followerFilter !== '50_500' || (row.followers_count >= 50 && row.followers_count <= 500))
    && (followerFilter !== 'over_500' || row.followers_count > 500)
    && (ageFilter !== 'recent' || row.account_created_at.includes('meses'))
    && (ageFilter !== 'older' || row.account_created_at.includes('años'))
    && matches(p.get('search'), row.name, row.handle, row.neighborhood, row.phone));
  const types = counts(state.citizens, row => row.user_type);
  return { ...page(rows, p), metrics: { total_registered: state.citizens.length, total_unclassified: types['Sin clasificar'] ?? 0,
    total_with_phone: state.citizens.filter(row => row.phone || row.has_phone).length, total_bots_detected: types.Bot ?? 0, total_positives: types.Positivo ?? 0,
    total_negatives: types.Negativo ?? 0, bot_percentage: state.citizens.length ? (types.Bot ?? 0) / state.citizens.length * 100 : 0 } };
}

export function createCitizen(state: DemoState, body: Record<string, string>) {
  const row = { id: crypto.randomUUID(), name: body.name || 'Contacto de demostración', handle: body.handle ?? '',
    neighborhood: body.neighborhood ?? '', zone: body.zone ?? '', total_reports: 0, phone: body.phone || null,
    followers_count: 0, following_count: 0, account_created_at: '', user_type: 'Sin clasificar', bot_probability: 0,
    channel: body.channel || 'Registro manual', sentiment_tendency: 'Neutral', notes: body.notes || '',
    contact_origin: body.contact_origin || 'otro', origin_observation: body.origin_observation || 'Alta local de demostración.', has_source_data: false };
  state.citizens.unshift(row);
  addAudit(state, 'citizens_created', row.id);
  return row;
}

export function citizenHistory(state: DemoState, citizen: DemoState['citizens'][number]) {
  const items = state.cases.filter(item => item.author === citizen.name && !item.duplicate_of);
  return { citizen, total_comments: items.length, relationship_status: items.length ? 'linked' : 'not_linked', relationship_note: 'Expedientes asociados al mismo alias en el corte.',
    comments: items.map(item => ({ case_id: item.id, author: item.author, comment_text: item.content, title: item.title, sentiment: item.sentiment,
      category: item.category, location: item.location, date_time: item.date_time, status: item.status, public_response: item.public_response,
      workflow_revision: item.workflow_revision, ai_suggestion: null, post: { cover_image: null, source: item.source, published_at: item.date_time,
        title: item.post_title ?? item.title, permalink_url: null } })) };
}
