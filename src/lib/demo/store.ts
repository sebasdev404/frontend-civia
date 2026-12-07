import type { CaseConsolidation, CaseCorrection, MetaSyncJob, PublicationContext } from '@/lib/api/client';
import { data, DEMO_EMAIL, DEMO_NAME, type DemoAccount, type DemoCase, type ReactionReview } from './data';
import { idle } from './reports';

const storeKey = 'orden-neiva-testeo-v2';
const term = 8 * 60 * 60 * 1000;
const demoAdmin: DemoAccount = { id: 'demo-admin', full_name: DEMO_NAME, email: DEMO_EMAIL, role: 'ADMIN',
  is_active: true, created_at: '', account_revision: 'corte' };

function initialState() {
  const accounts = structuredClone(data.accounts);
  const admin = accounts.findIndex(account => account.is_active && account.role === 'ADMIN');
  if (admin !== -1) accounts[admin] = { ...demoAdmin, created_at: accounts[admin].created_at };
  return {
    session: '' as string,
    expires_at: '',
    accounts,
    cases: structuredClone(data.cases),
    citizens: structuredClone(data.citizens),
    links: {} as Record<string, string[]>,
    corrections: [] as CaseCorrection[],
    consolidations: [] as CaseConsolidation[],
    contexts: {} as Record<string, PublicationContext>,
    reactions: {} as Record<string, ReactionReview>,
    model: data.model,
    analysis: { ...idle } as MetaSyncJob,
    analysisStarted: 0,
    jobs: {} as Record<string, MetaSyncJob>,
    newsSources: structuredClone(data.news_sources),
    audit: structuredClone(data.audit),
    webhooks: structuredClone(data.webhooks),
  };
}

export type DemoState = ReturnType<typeof initialState>;
type SavedState = Omit<DemoState, 'cases'> & { caseChanges: DemoCase[] };
let memory: DemoState | undefined;
let previousSaved: string | null | undefined;

export function readDemo(): DemoState {
  try {
    const saved = localStorage.getItem(storeKey);
    if (saved && saved !== previousSaved) {
      const { caseChanges, ...state } = JSON.parse(saved) as SavedState;
      const changes = new Map(caseChanges.map(item => [item.id, item]));
      const savedCases = data.cases.map(item => {
        const changed = changes.get(item.id);
        changes.delete(item.id);
        return changed ?? structuredClone(item);
      });
      memory = { ...state, cases: [...changes.values(), ...savedCases] };
      previousSaved = saved;
    }
  } catch {
    // Keep the active tab usable if browser storage is unavailable.
  }
  return memory ??= initialState();
}

export function writeDemo(state: DemoState) {
  memory = state;
  const { cases, ...rest } = state;
  const original = new Map(data.cases.map(item => [item.id, item]));
  const caseChanges = cases.filter(item => JSON.stringify(item) !== JSON.stringify(original.get(item.id)));
  try {
    const saved = JSON.stringify({ ...rest, caseChanges });
    localStorage.setItem(storeKey, saved);
    previousSaved = saved;
  } catch {
    // The active tab can continue with its current state.
  }
}

export function openSession(state: DemoState) {
  state.session = crypto.randomUUID();
  state.expires_at = new Date(Date.now() + term).toISOString();
  return sessionData(state);
}

export function sessionData(state: DemoState) {
  return { user: state.accounts.find(account => account.id === 'demo-admin') ?? demoAdmin,
    session_id: state.session, expires_at: state.expires_at };
}

export function addAudit(state: DemoState, action: string, target_id: string | null, details: Record<string, string> = {}) {
  state.audit.unshift({ id: crypto.randomUUID(), actor_name: DEMO_NAME, action, target_id, details, created_at: new Date().toISOString() });
}

export function detailForCase(state: DemoState, item: DemoCase) {
  const origin = item.post_id ? data.postById.get(item.post_id) : null;
  const links = new Set([item.comment_id, ...(state.links[item.id] ?? [])]);
  const linked_comments = [...links].flatMap(id => {
    const comment = id ? data.commentById.get(id) : undefined;
    return comment ? [{ post_id: comment.post_id, comment_id: comment.id, comment }] : [];
  });
  return { ...item, post_data: origin?.post, linked_comments };
}

export function currentContext(state: DemoState, id: string): PublicationContext | null {
  if (state.contexts[id]) return state.contexts[id];
  const post = data.postById.get(id)?.post;
  const context = data.opinion_posts.find(item => item.id === id);
  return post ? { summary: '', transcript: '', caption: post.message ?? '', title: post.title,
    source: context?.context_source ?? 'post_text', ready: context?.context_ready ?? false, is_video: context?.is_video ?? false } : null;
}

export function completeAnalysis(state: DemoState) {
  if (state.analysis.status !== 'running' || Date.now() - state.analysisStarted < 2000) return false;
  const detail = 'La demo conserva las clasificaciones guardadas al tomar el corte.';
  state.analysis = { ...state.analysis, status: 'success', progress: { ...state.analysis.progress,
    completed: 0, classified: 0, detail }, result: { detail } };
  return true;
}
