import type { AuthUser } from '@/lib/session';
import type { MetaSyncJob, PublicationDetail } from '@/lib/api/client';
import { data, DEMO_EMAIL, loadDemoSnapshot, type DemoAccount } from './data';
import { analytics, compare, counts, idle, inPeriod, localDay, matches, opinion, selected, selectPosts, territorial } from './reports';
import { caseAction, citizenHistory, consolidateTriage, createCitizen, json, listCases, listCitizens, missing, page, revisions, triage } from './operations';
import { addAudit, completeAnalysis, currentContext, detailForCase, openSession, readDemo, sessionData, writeDemo, type DemoState } from './store';

const monthLabel = new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export async function demoRequest(endpoint: string, options: RequestInit): Promise<Response> {
  options.signal?.throwIfAborted();
  await loadDemoSnapshot();
  options.signal?.throwIfAborted();
  const state = readDemo();
  const updated = completeAnalysis(state);
  const url = new URL(endpoint, 'https://orden-neiva.example');
  const [family, ...parts] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const method = options.method ?? 'GET';
  const body = typeof options.body === 'string' ? JSON.parse(options.body) : {};
  if (!(family === 'auth' && parts[0] === 'login') && (!state.session || Date.parse(state.expires_at) <= Date.now())) {
    return json({ code: 'NO_SESSION', detail: 'Abre la demostración para continuar.' }, 401);
  }
  const response = route(state, family, parts, url.searchParams, method, body);
  if (updated || (method !== 'GET' && response.ok)) writeDemo(state);
  return response;
}

function route(state: DemoState, family: string, parts: string[], p: URLSearchParams, method: string, body: Record<string, string>) {
  const [first, second] = parts;
  switch (family) {
    case 'auth': return auth(state, parts, method, body);
    case 'cases': {
      if (!first) return json(listCases(state, p));
      const item = state.cases.find(row => row.id === first);
      return item ? method === 'GET' ? json(detailForCase(state, item)) : caseAction(state, item, parts.slice(1).join('/'), body) : missing();
    }
    case 'case-corrections': case 'case-consolidations': return revisions(state, family, parts, body);
    case 'triage': return consolidateTriage(state, body as unknown as Parameters<typeof consolidateTriage>[1]);
    case 'citizens': return contacts(state, parts, p, method, body);
    case 'meta': return meta(state, parts, p, method);
    case 'publications': return publications(state, parts, p, method, body);
    case 'conversation': return conversation(state, parts, p, method, body);
    case 'analytics': return json(analytics(state.cases, p));
    case 'map': {
      const report = territorial(p);
      return json(first === 'incidents' ? report.items : report);
    }
    case 'system': return system(state, first, second, p, method, body);
    case 'ai':
      if (first === 'generate-smart-reply') return json({
        response_text: 'Gracias por compartir tu comentario. Podemos revisar la situación con el equipo de atención y confirmar los datos de ubicación para dar seguimiento.',
        topic: 'Borrador simulado de atención ciudadana',
      });
      return json({ status: 'Simulación', detail: 'La demostración usa respuestas de muestra y funciona sin consumo de IA.' });
    default: return missing();
  }
}

function auth(state: DemoState, parts: string[], method: string, body: Record<string, string>) {
  const [action, id] = parts;
  switch (action) {
    case 'login':
      return body.email === DEMO_EMAIL ? json(openSession(state)) : json({ detail: 'Usa el botón Entrar a la demo.' }, 401);
    case 'me': return json(sessionData(state));
    case 'logout': case 'logout-all': state.session = ''; state.expires_at = ''; return json({ message: 'Sesión de demo cerrada.' });
    case 'sessions': return json([{ created_at: new Date().toISOString(), expires_at: state.expires_at, is_current: true }]);
    case 'change-password': return json({ ...openSession(state), message: 'Cambio simulado. El acceso de demostración sigue disponible.' });
    case 'register': {
      if (state.accounts.some(account => account.email.toLowerCase() === body.email?.toLowerCase())) return json({ detail: 'Ya existe una cuenta de ejemplo con ese correo.' }, 409);
      const account: DemoAccount = { id: crypto.randomUUID(), email: body.email, full_name: body.full_name,
        department: body.department, role: body.role as AuthUser['role'], is_active: true, created_at: new Date().toISOString(),
        account_revision: 'demo-1', welcome_email_status: 'queued', welcome_email_detail: 'Correo de bienvenida simulado.' };
      state.accounts.unshift(account);
      addAudit(state, 'user_created', account.id, { rol: account.role });
      return json(account, 201);
    }
    case 'users': {
      if (!id) return json(state.accounts);
      const account = state.accounts.find(row => row.id === id);
      if (!account) return missing();
      if (method === 'DELETE') {
        if (id === 'demo-admin') return json({ detail: 'La cuenta de acceso de muestra debe permanecer activa.' }, 409);
        state.accounts = state.accounts.filter(row => row.id !== id);
        addAudit(state, 'user_deleted', id);
        return json({ message: 'Cuenta eliminada en la demo.' });
      }
      account.full_name = body.full_name;
      account.department = body.department;
      if (id !== 'demo-admin') { account.role = body.role as AuthUser['role']; account.is_active = String(body.is_active) === 'true'; }
      account.account_revision = crypto.randomUUID();
      addAudit(state, 'user_updated', id, { motivo: body.reason });
      return json(account);
    }
    default: return missing();
  }
}

function contacts(state: DemoState, [id, action]: string[], p: URLSearchParams, method: string, body: Record<string, string>) {
  if (!id) return json(method === 'GET' ? listCitizens(state, p) : createCitizen(state, body));
  if (id === 'import') return json({ detail: 'La carga de archivos está reservada a la plataforma con acceso autenticado.' }, 422);
  if (method === 'DELETE' || id === 'bulk-delete') {
    const wanted = id === 'bulk-delete' && Array.isArray(body.ids) ? body.ids as string[] : [id];
    const removed = state.citizens.filter(row => wanted.includes(row.id));
    state.citizens = state.citizens.filter(row => !wanted.includes(row.id));
    addAudit(state, 'citizens_deleted', null, { cantidad: String(removed.length) });
    return json({ success: true, deleted_count: removed.length, deleted_ids: removed.map(row => row.id) });
  }
  const citizen = state.citizens.find(row => row.id === id);
  if (!citizen) return missing();
  if (action === 'comments') return json(citizenHistory(state, citizen));
  if (action === 'reply') {
    const item = state.cases.find(row => row.id === body.case_id);
    if (!item) return missing();
    caseAction(state, item, 'public-response', body);
    return json({ success: true, case_id: item.id, status: item.status, public_response: item.public_response, workflow_revision: item.workflow_revision });
  }
  return json({ ...citizen, source_data: null });
}

function createJob(state: DemoState, scope: string) {
  const detail = 'Se consultó el corte estático de la plataforma.';
  const job: MetaSyncJob = { id: crypto.randomUUID(), scope, status: 'success', error: null,
    progress: { stage: 'done', detail }, result: { status: 'success', detail, posts_updated: 0, new_comments_captured: 0,
      timestamp: new Date().toLocaleTimeString('es-CO'), instagram_status: 'not_configured', instagram_detail: 'Captura histórica.' } };
  state.jobs[scope] = job;
  return job;
}

function meta(state: DemoState, [first, second]: string[], p: URLSearchParams, method: string) {
  if (first === 'months') {
    const values = Object.entries(counts(data.posts, post => post.month_key)).sort(([a], [b]) => b.localeCompare(a));
    return json([{ key: 'all', label: 'Todos los meses', count: data.posts.length }, ...values.map(([key, count]) => ({
      key, count, label: monthLabel.format(new Date(key + '-01T12:00:00Z')),
    }))]);
  }
  if (first === 'instagram' && second === 'status') return json({ status: 'ready', username: null, account_id: null,
    detail: 'Publicaciones y comentarios de Instagram guardados en el corte.', required_permissions: [], missing_permissions: [],
    permissions_checked: false, comments_available: data.posts.some(post => post.source === 'Instagram' && post.captured_comments) });
  if (first === 'triage-comments') return json(triage(state));
  if (first === 'sync-status') return json(state.jobs[p.get('scope') ?? 'connected'] ?? idle);
  if (first === 'sync-jobs') return json(Object.values(state.jobs).find(job => job.id === second) ?? idle);
  if (first === 'sync-live' && method === 'POST') return json(createJob(state, 'connected'));
  if (first === 'posts' && second) {
    const source = data.postById.get(second);
    if (!source) return missing();
    const linked = state.cases.filter(item => item.post_id === second && !item.duplicate_of);
    const byComment = new Map(linked.map(item => [item.comment_id, item.id]));
    return json({ ...source.post, cases_count: linked.length, cases: linked, raw_comments: source.comments.map(row => ({
      ...row, conversation_analysis: row, case_id: byComment.get(row.id),
    })) });
  }
  if (first === 'posts') {
    const rows = selectPosts(data.posts, p);
    const result = page(rows, p);
    return json(p.get('paginated') === 'true' ? { ...result, cases_total: rows.reduce((total, row) => total + row.cases_count, 0) } : result.items);
  }
  return missing();
}

function publications(state: DemoState, [first, second, third]: string[], p: URLSearchParams, method: string, body: Record<string, string>) {
  if (first === 'news') {
    if (second === 'sources' && !third && method === 'GET') return json(state.newsSources);
    if (second === 'sources' && third) {
      const item = state.newsSources.find(source => source.id === third);
      if (!item) return missing();
      item.enabled = String(body.enabled) === 'true';
      return json(item);
    }
    if (second === 'sources') {
      const item = { id: crypto.randomUUID(), name: body.name, url: '', status: 'ready', checked_at: new Date().toISOString(),
        detail: 'Fuente registrada solo para la demostración.', posts_count: 0, enabled: true };
      state.newsSources.unshift(item);
      return json(item);
    }
    if (second === 'update') return json(createJob(state, 'news-monitor'));
    const rows = data.news.filter(item => selected(p.get('source_id'), item.source_id) && selected(p.get('priority'), item.analysis?.priority ?? 'Por revisar')
      && selected(p.get('territory'), item.analysis?.territory) && selected(p.get('topic'), item.analysis?.topic)
      && matches(p.get('search'), item.title, item.message, item.analysis?.summary));
    const rank = (item: (typeof rows)[number]) => !item.analysis ? 3 : item.analysis.needs_review ? 4
      : ({ Alta: 0, Media: 1, Baja: 2, 'Por revisar': 4, 'Fuera de foco': 5 })[item.analysis.priority];
    const ranked = p.get('order') === 'recent' ? rows : [...rows].sort((a, b) => rank(a) - rank(b));
    const classified = rows.filter(item => item.analysis);
    return json({ ...page(ranked, p), model: data.news_model, ai_available: false, summary: { captured: rows.length, classified: classified.length,
      pending: rows.length - classified.length, high: rows.filter(item => item.analysis?.priority === 'Alta').length, review: rows.filter(item => item.analysis?.needs_review).length } });
  }
  if (first === 'sources') return json(data.sources);
  if (second === 'sync') return json(createJob(state, first === 'johan' ? 'connected' : `source:${first}`));
  if (second && third === 'refresh') return json(createJob(state, `post:${first}:${second}`));
  if (second) {
    const item = data.postById.get(second);
    if (!item) return missing();
    if (third === 'comments.csv') {
      const escape = (value: string) => `"${value.replaceAll('"', '""')}"`;
      const csv = ['autor,fecha,comentario', ...item.comments.map(row => [row.author, row.time ?? '', row.content].map(escape).join(','))].join('\r\n');
      return new Response('\uFEFF' + csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
    }
    const comments = item.comments.filter(row => matches(p.get('search'), row.author, row.content))
      .map(row => ({ id: row.id, author: row.author, content: row.content, time: row.time ?? undefined, likes_count: data.commentLikes.get(row.id),
        automation: { status: 'not_assessed', signals: [] as string[], label: 'Sin señales verificadas', explanation: 'El corte no incluye señales sobre perfiles individuales.' } }));
    const visible = page(p.get('signals_only') === 'true' ? [] : comments, p, 5);
    const reactionCount = data.reactions.find(row => row.post_id === second)?.captured_identities_count ?? 0;
    const detail: PublicationDetail = { ...item.post, metrics_status: item.post.metrics_status ?? 'not_checked',
      metrics_updated_at: item.post.metrics_updated_at ?? null, metrics_detail: 'Contadores guardados en el corte.',
      comments: visible.items, comments_total: visible.total, captured_comments: item.comments.length, comments_has_more: visible.has_more,
      identity_note: 'Los perfiles individuales se reservan en esta versión.', reaction_people: [], reaction_people_total: reactionCount,
      reaction_people_status: 'reserved', reaction_people_detail: 'Consulta los conteos por tipo de reacción en Opinión Johan.',
      reaction_people_truncated: false };
    return json(detail);
  }
  const source = p.get('source_id');
  return json(page(!source || source === 'all' || source === 'johan' ? selectPosts(data.posts, p) : [], p));
}

function conversation(state: DemoState, [first, second, third, fourth]: string[], p: URLSearchParams, method: string, body: Record<string, string>) {
  const rows = data.opinion_rows;
  if (!first) return json(opinion(p, state.model, state.analysis));
  if (first === 'months') return json(Object.entries(counts(rows, row => localDay(row.time).slice(0, 7))).sort(([a], [b]) => b.localeCompare(a))
    .map(([key, comments]) => ({ key, comments, label: monthLabel.format(new Date(key + '-01T12:00:00Z')) })));
  if (first === 'posts' && !second) {
    return json(opinion(p, state.model, state.analysis).posts.map(({ id, title }) => ({ id, title })));
  }
  if (first === 'posts' && third === 'context') {
    const context = currentContext(state, second);
    if (!context) return missing();
    if (method === 'GET') return json(context);
    const saved = { ...context, summary: body.summary, transcript: body.transcript, source: body.transcript ? 'transcript' : 'summary' };
    state.contexts[second] = saved;
    return json(saved);
  }
  if (first === 'posts' && third === 'reactions' && fourth === 'review') {
    const value = { mapping: body.mapping as unknown as Record<string, string>, reason: body.reason, revision: crypto.randomUUID() };
    state.reactions[second] = value;
    return json(value);
  }
  if (first === 'comparison') {
    const result = compare(p);
    return json({ ...result, months: result.periods.map(row => ({ ...row, month: row.key })) });
  }
  if (first === 'reactions') return json(reactions(state, p));
  if (first === 'analyze') return json({ processed: 0, detail: 'La demo usa las clasificaciones guardadas en el corte.' });
  if (first === 'analysis-jobs') {
    if (method === 'GET') return json(state.analysis);
    if (third === 'cancel') state.analysis = { ...state.analysis, status: 'cancelled' };
    else if (third === 'resume') {
      state.analysis.status = 'running';
      state.analysisStarted = Date.now();
    } else {
      if (state.analysis.status === 'running') return json({ ...state.analysis, already_running: true });
      state.analysis = { id: crypto.randomUUID(), scope: 'opinion', status: 'running', error: null, result: null,
        progress: { stage: 'analysis', detail: 'Consultando el análisis guardado…', model: state.model, filters: body, completed: 0 } };
      state.analysisStarted = Date.now();
    }
    return json(state.analysis);
  }
  return missing();
}

function reactions(state: DemoState, p: URLSearchParams) {
  const rows = data.reactions.filter(post => selected(p.get('post_id'), post.post_id) && inPeriod(p, post.published_at))
    .map(post => {
      const review = state.reactions[post.post_id];
      if (!review) return post;
      const subtotal = (kind: string) => post.type_coverage === 'inconsistent' ? 0
        : Object.entries(post.by_type).reduce((sum, [type, count]) => sum + (review.mapping[type] === kind ? count : 0), 0);
      const support = subtotal('support'), criticism = subtotal('criticism');
      return { ...post, support_interpreted: support, criticism_interpreted: criticism,
        unclassified: post.total === null ? null : Math.max(0, post.total - support - criticism), review };
    });
  const total = (field: 'total' | 'support_interpreted' | 'criticism_interpreted' | 'unclassified') =>
    rows.reduce((count, row) => count + (row[field] ?? 0), 0);
  const unknown = rows.filter(post => post.total === null).length;
  return { ...page(rows, p, 6), total_posts: rows.length, note: 'Reacciones guardadas e interpretaciones agregadas por publicación.',
    period: { basis: 'Fecha de publicación' }, summary: { reported_reactions: rows.length > unknown ? total('total') : null,
      support_interpreted: total('support_interpreted'), criticism_interpreted: total('criticism_interpreted'),
      unclassified: total('unclassified'), posts_without_total: unknown } };
}

function system(state: DemoState, first: string, second: string, p: URLSearchParams, method: string, body: Record<string, string>) {
  if (first === 'opinion-model') {
    if (method === 'PUT') {
      if (!data.models.some(option => option.id === body.model)) return json({ detail: 'Escoge un modelo de la lista de demostración.' }, 422);
      state.model = body.model;
      addAudit(state, 'opinion_model_updated', null, { model: state.model });
    }
    return json({ model: state.model, provider_configured: false, options: data.models });
  }
  if (first === 'diagnostics') {
    const saved = (detail: string) => ({ state: 'configured', status: 'Corte estático', detail });
    const offline = (detail: string) => ({ state: 'not_configured', status: 'Demo', detail });
    return json({ timestamp: data.overview.generated_at, backend: saved('La demo consulta un corte estático.'),
      postgres: { ...saved('Registros de la plataforma al tomar el corte.'), users_count: state.accounts.length, cases_count: state.cases.length },
      meta: offline('Los datos fueron capturados en la plataforma.'), ai: { ...offline('Se muestran las clasificaciones guardadas.'), model: state.model },
      smtp: offline('El envío de correo está desactivado en la demo.') });
  }
  if (first === 'audit') return json(page(state.audit, p));
  if (first === 'webhooks') {
    if (method === 'POST') {
      const event = state.webhooks.find(row => row.id === second);
      if (!event) return missing();
      event.status = 'processed';
      event.attempts++;
      return json(event);
    }
    return json({ items: state.webhooks, counts: counts(state.webhooks, row => row.status) });
  }
  return missing();
}
