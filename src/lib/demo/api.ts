import type { AuthUser } from '@/lib/session';
import type { MetaSyncJob, OpinionModelSettings, PublicationDetail } from '@/lib/api/client';
import { DEMO_EMAIL, allComments, news, postById, posts, sampleDate, type DemoAccount } from './data';
import { analytics, compare, counts, idle, inPeriod, limit, localDay, matches, offset, opinion, selected, selectPosts, territorial } from './reports';
import { caseAction, citizenHistory, consolidateTriage, createCitizen, json, listCases, listCitizens, missing, page, revisions, triage } from './operations';
import { addAudit, commentsForDemo, completeAnalysis, currentContext, detailForCase, openSession, readDemo, sessionData, writeDemo, type DemoState } from './store';

const models: OpinionModelSettings['options'] = [
  { id: 'gpt-6-luna', label: 'GPT-6 Luna', description: 'Perfil simulado para grandes volúmenes.' },
  { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', description: 'Perfil simulado para análisis generales.' },
  { id: 'gpt-6.2-astra', label: 'GPT-6.2 Astra', description: 'Perfil simulado para casos complejos.' },
];
const scopedNames = { facebook: 'Facebook', instagram: 'Instagram' } as const;
const monthLabel = new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export async function demoRequest(endpoint: string, options: RequestInit): Promise<Response> {
  options.signal?.throwIfAborted();
  // A short asynchronous turn lets existing loading feedback work in the demo.
  await new Promise(resolve => setTimeout(resolve, 90));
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
    case 'analytics': return json(analytics(commentsForDemo(state), state.cases, p));
    case 'map': {
      const report = territorial(allComments, state.cases, p);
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
    case 'sessions': return json([{ created_at: sampleDate(), expires_at: state.expires_at, is_current: true }]);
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
  if (id === 'import') {
    const preview = action === 'preview';
    const sample = [ { name: 'Contacto importado demo A', zone: 'Comuna 1', phone: null, whatsapp_username: 'demo_contacto_a' },
      { name: 'Contacto importado demo B', zone: 'Comuna 4', phone: null, whatsapp_username: 'demo_contacto_b' } ];
    if (!preview) for (const { name, zone, whatsapp_username } of sample) createCitizen(state, { name, zone, handle: whatsapp_username });
    return json({ preview, file_name: 'datos-simulados.csv', sheet_name: 'Demostración', columns: ['Nombre', 'Comuna'],
      column_mapping: { name: ['Nombre'], zone: ['Comuna'] }, sample, issues: [],
      summary: { total_processed: sample.length, new_citizens_added: sample.length, existing_updated: 0, unchanged: 0,
        rejected: 0, duplicates: 0, with_phone: 0, without_phone: sample.length },
      detail: 'La importación se simuló con dos contactos de muestra.' });
  }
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
  const detail = 'Consulta simulada completada con los registros de muestra.';
  const job: MetaSyncJob = { id: crypto.randomUUID(), scope, status: 'success', error: null,
    progress: { stage: 'done', detail }, result: { status: 'success', detail, posts_updated: posts.length, new_comments_captured: 0,
      timestamp: new Date().toLocaleTimeString('es-CO'), instagram_status: 'ready', instagram_detail: 'Conexión simulada.' } };
  state.jobs[scope] = job;
  return job;
}

function meta(state: DemoState, [first, second]: string[], p: URLSearchParams, method: string) {
  if (first === 'months') {
    const values = Object.entries(counts(posts, post => post.month_key)).sort(([a], [b]) => b.localeCompare(a));
    return json([{ key: 'all', label: 'Todos los meses', count: posts.length }, ...values.map(([key, count]) => ({
      key, count, label: monthLabel.format(new Date(key + '-01T12:00:00Z')),
    }))]);
  }
  if (first === 'instagram' && second === 'status') return json({ status: 'ready', username: 'orden_neiva_demo', account_id: 'demo-instagram',
    detail: 'Cuenta simulada para la demostración.', required_permissions: [], missing_permissions: [], permissions_checked: true, comments_available: true });
  if (first === 'triage-comments') return json(triage(state));
  if (first === 'sync-status') return json(state.jobs[p.get('scope') ?? 'connected'] ?? idle);
  if (first === 'sync-jobs') return json(Object.values(state.jobs).find(job => job.id === second) ?? idle);
  if (first === 'sync-live' && method === 'POST') return json(createJob(state, 'connected'));
  if (first === 'posts' && second) {
    const source = postById.get(second);
    if (!source) return missing();
    const linked = state.cases.filter(item => item.post_id === second && !item.duplicate_of);
    const byComment = new Map(linked.map(item => [item.comment_id, item.id]));
    return json({ ...source.post, cases_count: linked.length, cases: linked, raw_comments: source.comments.map(row => ({
      ...row, conversation_analysis: state.classified[row.id] ? { ...row, ...state.classified[row.id] } : row, case_id: byComment.get(row.id),
    })) });
  }
  if (first === 'posts') {
    const updated = posts.map(post => ({ ...post, cases_count: state.cases.filter(item => item.post_id === post.id && !item.duplicate_of).length }));
    const rows = selectPosts(updated, p);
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
      const item = { id: crypto.randomUUID(), name: body.name, url: '', status: 'ready', checked_at: sampleDate(),
        detail: 'Fuente registrada solo para la demostración.', posts_count: 0, enabled: true };
      state.newsSources.unshift(item);
      return json(item);
    }
    if (second === 'update') return json(createJob(state, 'news-monitor'));
    const rows = news.filter(item => selected(p.get('source_id'), item.source_id) && selected(p.get('priority'), item.analysis?.priority ?? 'Por revisar')
      && selected(p.get('territory'), item.analysis?.territory) && selected(p.get('topic'), item.analysis?.topic)
      && matches(p.get('search'), item.title, item.message, item.analysis?.summary));
    const ranked = p.get('order') === 'priority' ? [...rows].sort((a, b) => Number(b.analysis?.priority === 'Alta') - Number(a.analysis?.priority === 'Alta')) : rows;
    const classified = rows.filter(item => item.analysis);
    return json({ ...page(ranked, p), model: 'Simulación', ai_available: true, summary: { captured: rows.length, classified: classified.length,
      pending: rows.length - classified.length, high: rows.filter(item => item.analysis?.priority === 'Alta').length, review: rows.filter(item => item.analysis?.needs_review).length } });
  }
  if (first === 'sources') return json([
    { id: 'johan', name: 'Redes de Orden para Neiva · Demo', url: '', status: 'connected', detail: 'Publicaciones ficticias.',
      checked_at: sampleDate(), posts_count: posts.length },
  ]);
  if (second === 'sync') return json(createJob(state, first === 'johan' ? 'connected' : `source:${first}`));
  if (second && third === 'refresh') return json(createJob(state, `post:${first}:${second}`));
  if (second) {
    const item = postById.get(second);
    if (!item) return missing();
    if (third === 'comments.csv') {
      const escape = (value: string) => `"${value.replaceAll('"', '""')}"`;
      const csv = ['autor,fecha,comentario', ...item.comments.map(row => [row.author, row.time ?? '', row.content].map(escape).join(','))].join('\r\n');
      return new Response('\uFEFF' + csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
    }
    const comments = item.comments.filter(row => matches(p.get('search'), row.author, row.content))
      .map(row => ({ id: row.id, author: row.author, content: row.content, time: row.time ?? undefined, likes_count: 0,
        automation: { status: 'not_assessed', signals: [] as string[], label: 'Sin señales verificadas', explanation: 'Ejemplo de demostración.' } }));
    const visible = page(p.get('signals_only') === 'true' ? [] : comments, p, 5);
    const people = item.comments.slice(0, 12).map((comment, index) => ({ id: `${comment.id}-reaction`, name: comment.author,
      type: index % 3 === 0 ? 'LOVE' : 'LIKE', identity_verified: false }));
    const detail: PublicationDetail = { ...item.post, metrics_status: 'measured', metrics_updated_at: item.post.metrics_updated_at ?? null,
      metrics_detail: 'Métricas de demostración.', comments: visible.items,
      comments_total: visible.total, captured_comments: item.comments.length, comments_has_more: visible.has_more, identity_note: 'Perfiles y reacciones ficticios.',
      reaction_people: people.slice(offset(p, 'reactions_offset'), offset(p, 'reactions_offset') + limit(p, 5)), reaction_people_total: people.length,
      reaction_people_status: 'available', reaction_people_detail: 'Interacciones de ejemplo.', reaction_people_truncated: false };
    return json(detail);
  }
  const source = p.get('source_id');
  return json(page(selectPosts(posts, p).filter(post => !source || source === 'all' || source === 'johan' || post.source === scopedNames[source as keyof typeof scopedNames]), p));
}

function conversation(state: DemoState, [first, second, third, fourth]: string[], p: URLSearchParams, method: string, body: Record<string, string>) {
  const rows = commentsForDemo(state).filter(row => postById.get(row.post_id)?.post.source === 'Facebook');
  if (!first) return json(opinion(rows, p, state.model, state.analysis));
  if (first === 'months') return json(Object.entries(counts(rows, row => localDay(row.time).slice(0, 7))).sort(([a], [b]) => b.localeCompare(a))
    .map(([key, comments]) => ({ key, comments, label: monthLabel.format(new Date(key + '-01T12:00:00Z')) })));
  if (first === 'posts' && !second) {
    const ids = new Set(rows.filter(row => inPeriod(p, row.time)).map(row => row.post_id));
    return json(posts.filter(post => ids.has(post.id)).map(({ id, title }) => ({ id, title })));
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
    const result = compare(rows, p);
    return json({ ...result, months: result.periods.map(row => ({ ...row, month: row.key })) });
  }
  if (first === 'reactions') return json(reactions(state, p));
  if (first === 'analyze') return json({ processed: 0, detail: 'La revisión contextual de esta copia es una simulación.' });
  if (first === 'analysis-jobs') {
    if (method === 'GET') return json(state.analysis);
    if (third === 'cancel') state.analysis = { ...state.analysis, status: 'cancelled' };
    else if (third === 'resume') {
      state.analysis.status = 'running';
      state.analysisStarted = Date.now();
    } else {
      if (state.analysis.status === 'running') return json({ ...state.analysis, already_running: true });
      state.analysis = { id: crypto.randomUUID(), scope: 'opinion', status: 'running', error: null, result: null,
        progress: { stage: 'analysis', detail: 'Revisando comentarios de muestra…', model: state.model, filters: body, completed: 0 } };
      state.analysisStarted = Date.now();
    }
    return json(state.analysis);
  }
  return missing();
}

function reactions(state: DemoState, p: URLSearchParams) {
  const rows = posts.filter(post => post.source === 'Facebook' && selected(p.get('post_id'), post.id) && inPeriod(p, post.published_at))
    .map(post => {
      const total = post.reactions_count ?? 0;
      const review = state.reactions[post.id] ?? { mapping: { LOVE: 'support' }, reason: '', revision: 'demo-1' };
      const by_type = { LIKE: Math.floor(total * 0.6), LOVE: Math.floor(total * 0.21), CARE: Math.floor(total * 0.07), HAHA: Math.floor(total * 0.06),
        WOW: Math.floor(total * 0.03), SAD: Math.floor(total * 0.01), ANGRY: Math.floor(total * 0.02) };
      const interpreted = (kind: string) => Object.entries(by_type).reduce((count, [type, amount]) => count + (review.mapping[type] === kind ? amount : 0), 0);
      const support = interpreted('support'), criticism = interpreted('criticism');
      return { post_id: post.id, title: post.title, source_url: null, published_at: post.published_at.slice(0, 10), total,
        by_type, type_coverage: 'available', support_interpreted: support, criticism_interpreted: criticism, unclassified: total - support - criticism, review };
    });
  const total = (field: 'total' | 'support_interpreted' | 'criticism_interpreted' | 'unclassified') => rows.reduce((count, row) => count + row[field], 0);
  return { ...page(rows, p, 6), total_posts: rows.length, note: 'Las reacciones y sus interpretaciones son datos de muestra.',
    period: { basis: 'Fecha de publicación' }, summary: { reported_reactions: total('total'), support_interpreted: total('support_interpreted'),
      criticism_interpreted: total('criticism_interpreted'), unclassified: total('unclassified'), posts_without_total: 0 } };
}

function system(state: DemoState, first: string, second: string, p: URLSearchParams, method: string, body: Record<string, string>) {
  if (first === 'opinion-model') {
    if (method === 'PUT') {
      if (!models.some(option => option.id === body.model)) return json({ detail: 'Escoge un modelo de la lista de demostración.' }, 422);
      state.model = body.model;
      addAudit(state, 'opinion_model_updated', null, { model: state.model });
    }
    return json({ model: state.model, provider_configured: true, options: models });
  }
  if (first === 'diagnostics') {
    const record = (detail: string) => ({ state: 'operational', status: 'Simulado', detail });
    const provider = (detail: string) => ({ state: 'configured', status: 'Simulada', detail });
    return json({ timestamp: new Date().toISOString(), backend: { ...record('Servidor simulado con datos en el navegador.'), version: 'Demo' },
      postgres: { ...record('Cifras de ejemplo.'), latency_ms: 12, users_count: state.accounts.length, cases_count: state.cases.length },
      meta: provider('Fuentes ficticias de Facebook e Instagram.'), ai: { ...provider('Clasificación simulada en el navegador.'), model: state.model },
      smtp: provider('Ejemplos locales de estados de correo.') });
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
