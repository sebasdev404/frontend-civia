import type { AnalyticsOverview } from '@/lib/analytics';
import type { TerritorialReport } from '@/components/map/types';
import type { ConversationBreakdown, ConversationComment, ConversationOverview, MetaSyncJob, MonitoredPostSummary } from '@/lib/api/client';
import { endOfWeek, monthRange, type ComparisonData, type ComparisonUnit, type TemporalBucket } from '@/lib/periods';
import { data, day, type DemoCase } from './data';

const normalize = (value: string) => value.toLocaleLowerCase('es-CO').normalize('NFD').replace(/\p{Diacritic}/gu, '');
export const matches = (term: string | null, ...values: (string | null | undefined)[]) =>
  !term?.trim() || normalize(values.join(' ')).includes(normalize(term.trim()));
export const selected = (value: string | null, actual?: string | null) => !value || value === 'all' || normalize(value) === normalize(actual ?? '');
export const offset = (p: URLSearchParams, key = 'offset') => Math.max(0, Number(p.get(key) || 0) || 0);
export const limit = (p: URLSearchParams, fallback = 24) => Math.min(2500, Math.max(1, Number(p.get('limit') || fallback) || fallback));
export const localDay = (value?: string | null) => {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return new Date(Date.parse(value) - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
};

export function inPeriod(p: URLSearchParams, time?: string | null) {
  const dateFrom = p.get('date_from');
  const dateTo = p.get('date_to');
  const month = p.get('month');
  if (!dateFrom && !dateTo && (!month || month === 'all')) return true;
  const date = localDay(time);
  if (dateFrom || dateTo) return Boolean(date && (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo));
  return date.startsWith(month!);
}

export function counts<T>(items: readonly T[], key: (item: T) => string | null | undefined): Record<string, number> {
  const result: Record<string, number> = Object.create(null);
  for (const item of items) {
    const name = key(item);
    if (name) result[name] = (result[name] ?? 0) + 1;
  }
  return result;
}

export const idle: MetaSyncJob = { id: null, scope: null, status: 'idle', progress: {}, result: null, error: null };
const classified = (row: ConversationComment) => row.status === 'analyzed' && !row.needs_review;

export function breakdown(rows: readonly ConversationComment[]): ConversationBreakdown {
  const groups: ConversationBreakdown = { total: rows.length, support: 0, criticism: 0, mixed: 0, neutral: 0, pending: 0, uncertain: 0, emoji_only: 0, symbols_only: 0 };
  for (const row of rows) {
    if (row.status === 'not_applicable' && (row.content_kind === 'emoji_only' || row.content_kind === 'symbols_only')) groups[row.content_kind]++;
    else if (row.status === 'pending') groups.pending++;
    else if (row.needs_review || row.stance === 'unclear') groups.uncertain++;
    else groups[row.stance ?? 'neutral']++;
  }
  return groups;
}

function mondayOf(dayLabel: string) {
  const date = new Date(dayLabel + 'T12:00:00Z');
  return new Date(date.getTime() - ((date.getUTCDay() + 6) % 7) * day).toISOString().slice(0, 10);
}

function weekStart(key: string) {
  const [year, week] = key.split('-W');
  const first = mondayOf(year + '-01-04');
  return new Date(Date.parse(first + 'T12:00:00Z') + (Number(week) - 1) * 7 * day).toISOString().slice(0, 10);
}

export function timeline(rows: ConversationComment[], includeEmotions = true) {
  const days = new Map<string, ConversationComment[]>(), weeks = new Map<string, ConversationComment[]>();
  for (const row of rows) {
    const date = localDay(row.time);
    if (!date) continue;
    for (const [group, key] of [[days, date], [weeks, mondayOf(date)]] as const) {
      const bucket = group.get(key) ?? [];
      bucket.push(row);
      group.set(key, bucket);
    }
  }
  const format = (buckets: Map<string, ConversationComment[]>): TemporalBucket[] => [...buckets.entries()]
    .sort(([first], [next]) => first.localeCompare(next)).map(([date, values]) => {
      const group = breakdown(values);
      return { date, comments: group.total, support: group.support, criticism: group.criticism, mixed: group.mixed, neutral: group.neutral,
        review: group.pending + group.uncertain, emoji_only: group.emoji_only, symbols_only: group.symbols_only,
        topics: counts(values.filter(classified), row => row.topic || 'Sin clasificar'),
        ...(includeEmotions ? { emotions: counts(values, row => row.status === 'analyzed' ? row.emotion : 'Sin análisis emocional') } : {}) };
    });
  return { daily: format(days), weekly: format(weeks), unknown_dates: rows.filter(row => !localDay(row.time)).length };
}

function matchesCategory(row: ConversationComment, key: string | null) {
  switch (key) {
    case null: case 'all': return true;
    case 'review': return row.needs_review;
    case 'pending': return row.status === 'pending';
    case 'uncertain': return row.status === 'analyzed' && row.needs_review;
    case 'unclear': return row.review_reason === 'ambiguous_stance';
    case 'undated': return !localDay(row.time);
    case 'text_with_emoji': case 'symbols_only': case 'emoji_only': return row.content_kind === key;
    case 'implicit_stance': return row.review_reason === 'implicit_stance';
    default: return classified(row) && row.stance === key;
  }
}

export function opinion(p: URLSearchParams, model: string, analysisJob: MetaSyncJob): ConversationOverview {
  const hasRange = p.has('date_from') || p.has('date_to');
  const scope = new URLSearchParams(p);
  scope.delete('month');
  let posts = data.opinion_posts.filter(post => selected(p.get('post_id'), post.id) && (hasRange || selected(p.get('month'), post.month)));
  const matchedPosts = new Set(posts.map(post => post.id));
  const rows = data.opinion_rows.filter(row => matchedPosts.has(row.post_id));
  const scoped = rows.filter(row => inPeriod(scope, row.time));
  const filtered = scoped.filter(row => matchesCategory(row, p.get('stance')) && selected(p.get('audience'), row.audience)
    && selected(p.get('topic'), row.topic) && selected(p.get('narrative'), row.narrative)
    && (p.get('classified_only') !== 'true' || classified(row)) && matches(p.get('search'), row.content, row.post_title, row.author));
  const usable = scoped.filter(classified);
  const pending = scoped.filter(row => row.status === 'pending');
  const overall = breakdown(scoped);
  const audience_breakdown = { all: overall, public: breakdown(scoped.filter(row => row.audience === 'public')),
    page: breakdown(scoped.filter(row => row.audience === 'page')) };
  if (hasRange) {
    const datedPosts = new Set(scoped.map(row => row.post_id));
    posts = posts.filter(post => datedPosts.has(post.id));
  }
  const themes = new Map<string, { topic: string; narrative: string; label: string; count: number }>();
  for (const row of usable) {
    const key = JSON.stringify([row.topic, row.narrative]);
    const entry = themes.get(key);
    if (entry) entry.count++;
    else themes.set(key, { topic: row.topic, narrative: row.narrative, label: row.narrative_label ?? row.narrative, count: 1 });
  }
  return {
    period: { date_from: p.get('date_from'), date_to: p.get('date_to'), basis: 'Fecha del comentario', unknown_dates: rows.filter(row => !localDay(row.time)).length },
    summary: { captured: scoped.length, analyzed: scoped.filter(row => row.status === 'analyzed').length,
      pending: pending.length, pending_with_context: pending.filter(row => row.context_source !== 'missing').length,
      pending_eligible: pending.length, uncertain: overall.uncertain, review: scoped.filter(row => row.needs_review).length,
      stances: counts(usable, row => row.stance), anger_in_support: usable.filter(row => row.stance === 'support' && row.emotion === 'Enojo o ira').length,
      reported: posts.reduce((total, post) => total + post.reported, 0), posts_missing_context: posts.filter(post => !post.context_ready).length,
      neutral_recheck_eligible: scoped.filter(row => row.status === 'analyzed' && row.stance === 'neutral').length, audience_breakdown,
      content_kinds: counts(scoped, row => row.content_kind), review_reasons: counts(scoped, row => row.review_reason) },
    timeline: timeline(filtered), themes: [...themes.values()].sort((a, b) => b.count - a.count).slice(0, 20),
    posts, items: filtered.slice(offset(p), offset(p) + limit(p, 30)), total: filtered.length, has_more: filtered.length > offset(p) + limit(p, 30),
    ai_available: false, automatic_analysis: false, analysis_status: analysisJob.status, analysis_model: model, analysis_job: analysisJob,
  };
}

export function compare(p: URLSearchParams): ComparisonData {
  const unit: ComparisonUnit = p.get('unit') === 'week' ? 'week' : p.get('unit') === 'day' ? 'day' : 'month';
  const picked = data.opinion_rows.filter(row => selected(p.get('post_id'), row.post_id));
  const keys = [...new Set((p.get('periods') ?? p.get('months') ?? '').split(',').filter(Boolean))].sort();
  return { unit, basis: 'Fecha del comentario, hora de Colombia', unknown_dates: picked.filter(row => !localDay(row.time)).length,
    periods: keys.map(key => {
      const start = unit === 'week' && key.includes('-W') ? weekStart(key) : key;
      const range = unit === 'month' ? monthRange(key) : { date_from: start, date_to: unit === 'week' ? endOfWeek(start) : start };
      const dates = new URLSearchParams({ ...range });
      const group = breakdown(picked.filter(row => inPeriod(dates, row.time)));
      return { ...range, key, label: key, comments: group.total, support: group.support, criticism: group.criticism, mixed: group.mixed,
        neutral: group.neutral, review: group.pending + group.uncertain, emoji_only: group.emoji_only, symbols_only: group.symbols_only };
    }) };
}

export function territorial(p: URLSearchParams, paginate = true): TerritorialReport {
  const { items, unlocated, summary } = data.map;
  const dates = new Set([...items, ...unlocated].filter(row => inPeriod(p, row.date_time)).map(row => row.source_comment_id));
  const matchesFilters = (row: (typeof items | typeof unlocated)[number]) =>
    inPeriod(p, row.date_time) && selected(p.get('category'), row.category) && selected(p.get('priority'), row.priority)
    && selected(p.get('status'), row.status) && selected(p.get('source'), row.source)
    && matches(p.get('search'), row.title, row.description, row.case_id, 'neighborhood' in row ? row.neighborhood : null);
  const points = items.filter(row => matchesFilters(row) && selected(p.get('zone'), row.zone));
  const withoutLocation = unlocated.filter(matchesFilters);
  const start = offset(p, 'unlocated_offset');
  const size = Math.min(100, Math.max(1, Number(p.get('unlocated_limit')) || 30));
  return { items: points, summary: { comments_in_period: dates.size,
    located_comments: new Set(points.map(row => row.source_comment_id)).size, unlocated_comments: withoutLocation.length,
    unknown_dates: summary.unknown_dates, exact_coordinates_verified: summary.exact_coordinates_verified,
    without_case: points.filter(row => !row.case_id).length },
    unlocated: paginate ? withoutLocation.slice(start, start + size) : withoutLocation, unlocated_total: withoutLocation.length };
}

function captureCounts(p: URLSearchParams): AnalyticsOverview['capture'] {
  const captures = data.captured.filter(row => inPeriod(p, row.time));
  const countBySource = counts(captures, row => data.postById.get(row.post_id)?.post.source || 'Sin fuente registrada');
  const reportPosts = data.posts.filter(post => inPeriod(p, post.capture_date));
  const channels = data.overview.capture.channels.map(({ source }) => {
    const sourcePosts = reportPosts.filter(post => post.source === source);
    return { source, posts: sourcePosts.length, captured_comments: countBySource[source] ?? 0,
      reported_comments: sourcePosts.reduce((sum, post) => sum + Math.max(0, post.reported_comments ?? 0), 0),
      reported_unknown_posts: sourcePosts.filter(post => post.reported_comments == null || post.reported_comments < 0).length };
  }).sort((first, second) => second.captured_comments - first.captured_comments || first.source.localeCompare(second.source));
  const terms = new Map<string, number>();
  for (const [date, recorded] of Object.entries(data.term_days)) {
    if (!inPeriod(p, date)) continue;
    for (const [word, count] of Object.entries(recorded)) terms.set(word, count + (terms.get(word) ?? 0));
  }
  return { posts: reportPosts.length, captured_comments: captures.length,
    reported_comments: channels.reduce((sum, row) => sum + row.reported_comments, 0),
    reported_unknown_posts: channels.reduce((sum, row) => sum + row.reported_unknown_posts, 0),
    posts_without_capture: reportPosts.filter(post => post.capture_status === 'missing').length,
    unreadable_captures: reportPosts.filter(post => post.capture_status === 'unreadable').length, channels,
    top_terms: [...terms].sort(([first, a], [second, b]) => b - a || first.localeCompare(second)).slice(0, 12).map(([term, count]) => ({ term, count })) };
}

export function analytics(cases: DemoCase[], p: URLSearchParams): AnalyticsOverview {
  const baseline = data.overview;
  const filtered = p.has('date_from') || p.has('date_to');
  const facebook = data.opinion_rows.filter(row => inPeriod(p, row.time));
  const stored = cases.filter(item => inPeriod(p, item.date_time));
  const live = stored.filter(item => !item.duplicate_of);
  const active = live.filter(item => ['Pendiente', 'Nuevo', 'En Gestión'].includes(item.status));
  const statuses = counts(live, item => item.status || 'Sin clasificar');
  const map = filtered ? territorial(p, false) : null;
  const usable = facebook.filter(classified);
  return {
    ...baseline,
    period: { ...baseline.period!, date_from: p.get('date_from'), date_to: p.get('date_to') },
    timeline: filtered ? { ...timeline(facebook, false), unknown_dates: baseline.timeline?.unknown_dates } : baseline.timeline,
    cases: { stored: stored.length, total: live.length, duplicates_excluded: stored.length - live.length, open: active.length,
      unknown_dates: cases.filter(item => !localDay(item.date_time)).length,
      pending: (statuses.Pendiente ?? 0) + (statuses.Nuevo ?? 0), in_progress: statuses['En Gestión'] ?? 0, resolved: statuses.Resuelto ?? 0,
      no_request: statuses['No requiere gestión'] ?? 0, critical_open: active.filter(item => ['Alta', 'Crítica'].includes(item.priority)).length,
      priority_open: active.filter(item => item.priority_action).length, source_needs_review: live.filter(item => item.provenance_status === 'needs_review').length,
      statuses, priorities: counts(live, item => item.priority || 'Sin clasificar'),
      categories: counts(live, item => item.category || 'Sin clasificar'), emotions: counts(live, item => item.sentiment || 'Sin clasificar'),
      channels: counts(live, item => item.source || 'Sin fuente registrada'), departments: counts(live, item => item.assigned_department || 'Sin clasificar') },
    capture: filtered ? captureCounts(p) : baseline.capture,
    contextual: filtered ? { source: 'Facebook', captured_text_comments: facebook.filter(row => row.status !== 'not_applicable').length,
      analyzed: facebook.filter(row => row.status === 'analyzed').length, pending: facebook.filter(row => row.status === 'pending').length,
      review: facebook.filter(row => row.needs_review).length, usable: usable.length, stances: counts(usable, row => row.stance),
      emoji_only: facebook.filter(row => row.content_kind === 'emoji_only').length,
      symbols_only: facebook.filter(row => row.content_kind === 'symbols_only').length } : baseline.contextual,
    territorial: map ? { ...baseline.territorial, traceable_rows: map.items.length, captured_mentions: map.items.length,
      excluded_rows: map.unlocated_total, locations: Object.entries(counts(map.items, item => item.neighborhood)).map(([location, mentions]) => ({ location, mentions }))
        .sort((a, b) => b.mentions - a.mentions).slice(0, 10) } : baseline.territorial,
  };
}

export function selectPosts(rows: MonitoredPostSummary[], p: URLSearchParams) {
  const hasRange = p.has('date_from') || p.has('date_to');
  return rows.filter(post => selected(p.get('network'), post.source) && (hasRange
    ? inPeriod(p, post.published_at) : selected(p.get('month'), post.month_key))
    && (p.get('cases_only') !== 'true' || post.cases_count > 0) && matches(p.get('search'), post.title, post.message));
}
