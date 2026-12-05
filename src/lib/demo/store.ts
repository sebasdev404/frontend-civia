import type { CaseConsolidation, CaseCorrection, ConversationComment, MetaSyncJob, NewsSource, PublicationContext } from '@/lib/api/client';
import { accounts, allComments, cases, citizens, DEMO_NAME, news, postById, sampleDate, type DemoCase } from './data';
import { idle, inPeriod, selected } from './reports';

const storeKey = 'orden-neiva-testeo-v1';
const term = 8 * 60 * 60 * 1000;
interface AuditRow { id: string; actor_name: string; action: string; target_id: string | null; details: Record<string, string>; created_at: string }
const makeSource = (id: string, name: string): NewsSource => ({
  id, name, url: '', status: 'ready', detail: 'Fuente simulada.', checked_at: sampleDate(),
  posts_count: news.filter(item => item.source_id === id).length, enabled: true,
});

export function initialState() {
  const audit: AuditRow[] = [
    { id: 'audit-demo-1', actor_name: DEMO_NAME, action: 'admin_bootstrapped', target_id: 'demo-admin', details: { entorno: 'Demostración' }, created_at: sampleDate(3) },
    { id: 'audit-demo-2', actor_name: 'Equipo demo', action: 'user_created', target_id: 'demo-territorio', details: { rol: 'OPERADOR' }, created_at: sampleDate(2) },
    { id: 'audit-demo-3', actor_name: DEMO_NAME, action: 'opinion_model_updated', target_id: null, details: { model: 'gpt-6.2-sol' }, created_at: sampleDate(1) },
  ];
  return {
    session: '' as string,
    expires_at: '',
    accounts: structuredClone(accounts),
    cases: structuredClone(cases),
    citizens: structuredClone(citizens),
    links: {} as Record<string, string[]>,
    corrections: [] as CaseCorrection[],
    consolidations: [] as CaseConsolidation[],
    contexts: {} as Record<string, PublicationContext>,
    reactions: {} as Record<string, {mapping: Record<string, string>; reason: string; revision: string}>,
    model: 'gpt-6.2-sol',
    classified: {} as Record<string, Partial<ConversationComment>>,
    analysis: { ...idle } as MetaSyncJob,
    analysisStarted: 0,
    jobs: {} as Record<string, MetaSyncJob>,
    newsSources: [makeSource('demo-local-news', 'Boletín local demo'), makeSource('demo-neighborhood-news', 'Red de barrios demo')],
    audit,
    webhooks: ['processed', 'queued', 'waiting_source'].map((status, index) => ({ id: `demo-hook-${index + 1}`, status,
      attempts: index === 0 ? 1 : 0, error: null as string | null, received_at: sampleDate(index + 1) })),
  };
}

export type DemoState = ReturnType<typeof initialState>;
let memory: DemoState | undefined;

export function readDemo(): DemoState {
  try {
    const saved = localStorage.getItem(storeKey);
    if (saved) return JSON.parse(saved) as DemoState;
  } catch {
    // Browser privacy settings can disable storage; keep the active tab usable.
  }
  return (memory ??= initialState());
}

export function writeDemo(state: DemoState) {
  memory = state;
  try { localStorage.setItem(storeKey, JSON.stringify(state)); } catch { /* Tab memory still holds the changes. */ }
}

export function openSession(state: DemoState) {
  state.session = crypto.randomUUID();
  state.expires_at = new Date(Date.now() + term).toISOString();
  return sessionData(state);
}

export function sessionData(state: DemoState) {
  return { user: state.accounts.find(account => account.id === 'demo-admin') ?? accounts[0],
    session_id: state.session, expires_at: state.expires_at };
}

export function addAudit(state: DemoState, action: string, target_id: string | null, details: Record<string, string> = {}) {
  state.audit.unshift({ id: crypto.randomUUID(), actor_name: DEMO_NAME, action, target_id, details, created_at: new Date().toISOString() });
}

export function commentsForDemo(state: DemoState) {
  return allComments.map(row => state.classified[row.id] ? { ...row, ...state.classified[row.id] } : row);
}

export function detailForCase(state: DemoState, item: DemoCase) {
  const origin = item.post_id ? postById.get(item.post_id) : null;
  const links = new Set([item.comment_id, ...(state.links[item.id] ?? [])]);
  return { ...item, post_data: origin?.post, linked_comments: allComments.filter(comment => links.has(comment.id)).map(comment => ({
    post_id: comment.post_id, comment_id: comment.id, comment,
  })) };
}

export function currentContext(state: DemoState, id: string): PublicationContext | null {
  if (state.contexts[id]) return state.contexts[id];
  const post = postById.get(id)?.post;
  return post ? { summary: '', transcript: '', caption: post.message ?? '', title: post.title,
    source: 'post_text', ready: true, is_video: post.media_type === 'video' } : null;
}

export function completeAnalysis(state: DemoState) {
  if (state.analysis.status !== 'running' || Date.now() - state.analysisStarted < 2000) return false;
  const scope = state.analysis.progress.filters ?? {};
  const values = Object.fromEntries(Object.entries(scope).filter(([, value]) => typeof value === 'string')) as Record<string, string>;
  const period = new URLSearchParams(values);
  const targets = commentsForDemo(state).filter(row => postById.get(row.post_id)?.post.source === 'Facebook' && selected(scope.post_id ?? null, row.post_id)
    && inPeriod(period, row.time) && (scope.recheck_neutral ? row.stance === 'neutral' : row.status === 'pending' || (scope.include_review && row.needs_review)));
  for (const [index, row] of targets.entries()) {
    const stance = index % 3 === 0 ? 'criticism' : index % 3 === 1 ? 'neutral' : 'support';
    state.classified[row.id] = { stance, status: 'analyzed', needs_review: false, review_reason: null,
      emotion: stance === 'criticism' ? 'Enojo o ira' : stance === 'support' ? 'Alegría' : 'Neutral', confidence: 0.91,
      explanation: 'Clasificación simulada aplicada en la demostración.' };
  }
  const detail = `Simulación terminada. ${targets.length} comentarios revisados.`;
  state.analysis = { ...state.analysis, status: 'success', progress: { ...state.analysis.progress, completed: targets.length,
    total: targets.length, classified: targets.length, uncertain: 0, detail }, result: { status: 'success', detail } };
  return true;
}
