import type { AnalyticsOverview } from '@/lib/analytics';
import type { TerritorialReport } from '@/components/map/types';
import type { ConversationBreakdown, ConversationComment, ConversationOverview, MetaSyncJob, MonitoredPostSummary } from '@/lib/api/client';
import { emotionName } from '@/lib/emotions';
import { endOfWeek, monthRange, type ComparisonData, type ComparisonUnit, type TemporalBucket } from '@/lib/periods';
import { day, locations, posts, sampleDate, topics, type DemoCase } from './data';

const normalize = (value: string) => value.toLocaleLowerCase('es-CO').normalize('NFD').replace(/\p{Diacritic}/gu, '');
export const matches = (term: string | null, ...values: (string | null | undefined)[]) =>
  !term?.trim() || normalize(values.join(' ')).includes(normalize(term.trim()));
export const selected = (value: string | null, actual?: string | null) => !value || value === 'all' || normalize(value) === normalize(actual ?? '');
export const offset = (p: URLSearchParams, key = 'offset') => Math.max(0, Number(p.get(key) || 0) || 0);
export const limit = (p: URLSearchParams, fallback = 24) => Math.min(2500, Math.max(1, Number(p.get('limit') || fallback) || fallback));
export const localDay = (value?: string | null) => value && Number.isFinite(Date.parse(value))
  ? new Date(Date.parse(value) - 5 * 60 * 60 * 1000).toISOString().slice(0, 10) : '';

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

export function breakdown(rows: readonly ConversationComment[]): ConversationBreakdown {
  const groups: ConversationBreakdown = { total: rows.length, support: 0, criticism: 0, mixed: 0, neutral: 0, pending: 0, uncertain: 0, emoji_only: 0, symbols_only: 0 };
  for (const row of rows) {
    if (row.content_kind === 'emoji_only' || row.content_kind === 'symbols_only') groups[row.content_kind]++;
    else if (row.status === 'pending') groups.pending++;
    else if (row.needs_review || row.stance === 'unclear' || !row.stance) groups.uncertain++;
    else groups[row.stance]++;
  }
  return groups;
}

export function timeline(rows: ConversationComment[]) {
  const days = new Map<string, ConversationComment[]>(), weeks = new Map<string, ConversationComment[]>();
  for (const row of rows) {
    const date = localDay(row.time);
    if (!date) continue;
    const time = new Date(`${date}T12:00:00Z`);
    const monday = new Date(time.getTime() - ((time.getUTCDay() + 6) % 7) * day).toISOString().slice(0, 10);
    for (const [group, key] of [[days, date], [weeks, monday]] as const) {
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
        topics: counts(values.filter(row => row.status === 'analyzed'), row => row.topic), emotions: counts(values, row => emotionName(row.emotion)) };
    });
  return { daily: format(days), weekly: format(weeks), unknown_dates: rows.filter(row => !row.time).length };
}

function matchesCategory(row: ConversationComment, key: string | null) {
  switch (key) {
    case 'review': return row.needs_review;
    case 'pending': return row.status === 'pending';
    case 'uncertain': return row.status === 'analyzed' && row.needs_review;
    case 'undated': return !row.time;
    case 'text_with_emoji': case 'symbols_only': case 'emoji_only': return row.content_kind === key;
    case 'implicit_stance': return row.review_reason === 'implicit_stance';
    default: return selected(key, row.stance);
  }
}

export function opinion(rows: ConversationComment[], p: URLSearchParams, model: string, analysisJob: MetaSyncJob): ConversationOverview {
  const scoped = rows.filter(row => selected(p.get('post_id'), row.post_id) && inPeriod(p, row.time));
  const filtered = scoped.filter(row => matchesCategory(row, p.get('stance')) && selected(p.get('audience'), row.audience)
    && selected(p.get('topic'), row.topic) && selected(p.get('narrative'), row.narrative)
    && (p.get('classified_only') !== 'true' || row.status === 'analyzed') && matches(p.get('search'), row.content, row.post_title, row.author));
  const analyzed = scoped.filter(row => row.status === 'analyzed');
  const overall = breakdown(scoped), publicGroup = breakdown(scoped.filter(row => row.audience !== 'page'));
  const pageGroup = breakdown(scoped.filter(row => row.audience === 'page'));
  const postCounts = counts(scoped, row => row.post_id);
  const visiblePosts = posts.filter(post => postCounts[post.id]);
  const themes = new Map<string, { topic: string; narrative: string; label: string; count: number }>();
  for (const row of analyzed) {
    const key = JSON.stringify([row.topic, row.narrative]);
    const entry = themes.get(key);
    if (entry) entry.count++;
    else themes.set(key, { topic: row.topic, narrative: row.narrative, label: topics[row.narrative as keyof typeof topics] ?? row.narrative, count: 1 });
  }
  return {
    period: { date_from: p.get('date_from'), date_to: p.get('date_to'), basis: 'Fecha del comentario · datos simulados', unknown_dates: scoped.filter(row => !row.time).length },
    summary: { captured: scoped.length, analyzed: analyzed.length, pending: overall.pending, pending_with_context: overall.pending,
      pending_eligible: overall.pending, uncertain: overall.uncertain, review: overall.pending + overall.uncertain,
      stances: counts(analyzed, row => row.stance), anger_in_support: analyzed.filter(row => row.stance === 'support' && row.emotion === 'Enojo o ira').length,
      reported: visiblePosts.reduce((total, post) => total + (post.reported_comments ?? 0), 0), posts_missing_context: 0,
      neutral_recheck_eligible: overall.neutral, audience_breakdown: { all: overall, public: publicGroup, page: pageGroup },
      content_kinds: counts(scoped, row => row.content_kind), review_reasons: counts(scoped, row => row.review_reason) },
    timeline: timeline(filtered), themes: [...themes.values()].sort((a, b) => b.count - a.count).slice(0, 20),
    posts: visiblePosts.map(post => ({ id: post.id, title: post.title, month: post.month_key, captured: postCounts[post.id],
      reported: post.reported_comments ?? 0, context_ready: true, context_source: 'post_text', is_video: post.media_type === 'video' })),
    items: filtered.slice(offset(p), offset(p) + limit(p, 30)), total: filtered.length, has_more: filtered.length > offset(p) + limit(p, 30),
    ai_available: true, automatic_analysis: false, analysis_status: analysisJob.status, analysis_model: model, analysis_job: analysisJob,
  };
}

export function compare(rows: ConversationComment[], p: URLSearchParams): ComparisonData {
  const unit: ComparisonUnit = p.get('unit') === 'week' ? 'week' : p.get('unit') === 'day' ? 'day' : 'month';
  const picked = rows.filter(row => selected(p.get('post_id'), row.post_id));
  const keys = (p.get('periods') ?? p.get('months') ?? '').split(',').filter(Boolean);
  return { unit, basis: 'Fecha del comentario · datos simulados', unknown_dates: picked.filter(row => !row.time).length,
    periods: keys.map(key => {
      const range = unit === 'month' ? monthRange(key) : { date_from: key, date_to: unit === 'week' ? endOfWeek(key) : key };
      const group = breakdown(picked.filter(row => inPeriod(new URLSearchParams({ ...range }), row.time)));
      return { ...range, key, label: key, comments: group.total, support: group.support, criticism: group.criticism, mixed: group.mixed,
        neutral: group.neutral, review: group.pending + group.uncertain, emoji_only: group.emoji_only, symbols_only: group.symbols_only };
    }) };
}

type TerritorialPoint = TerritorialReport['items'][number];
export function territorial(rows: ConversationComment[], cases: DemoCase[], p: URLSearchParams): TerritorialReport {
  const linked = new Map(cases.filter(item => !item.duplicate_of).map(item => [item.comment_id, item]));
  const points: TerritorialPoint[] = [];
  const unlocated: TerritorialReport['unlocated'] = [];
  const filtered = rows.filter(row => inPeriod(p, row.time) && matches(p.get('search'), row.content, row.post_title, linked.get(row.id)?.id));
  for (const row of filtered) {
    const item = linked.get(row.id);
    const place = locations.find(location => matches(location.neighborhood, row.content));
    const base = { id: row.id, title: item?.title ?? row.post_title, description: row.content, category: row.topic,
      date_time: row.time, source_url: null, case_id: item?.id ?? null };
    if (!place) {
      unlocated.push({ ...base, reason: 'El comentario de ejemplo no identifica un lugar.' });
      continue;
    }
    points.push({ ...base, ...place, priority: item?.priority ?? null, status: item?.status ?? null,
      sentiment: row.emotion, source: item?.source ?? (posts.find(post => post.id === row.post_id)?.source ?? 'Facebook'),
      reports_count: 1, comment_date: row.time, evidence_text: place.neighborhood, location_precision: 'area_reference',
      municipality: 'Neiva', municipality_explicit: false, location_note: 'Ubicación aproximada, usada como ejemplo.',
      decision_support: ['Revisar el comentario y confirmar la ubicación con el equipo de atención.'] });
  }
  return { items: points, summary: { comments_in_period: filtered.length, located_comments: points.length, unlocated_comments: unlocated.length,
    unknown_dates: filtered.filter(row => !row.time).length, exact_coordinates_verified: 0, without_case: points.filter(row => !row.case_id).length },
    unlocated: unlocated.slice(offset(p, 'unlocated_offset'), offset(p, 'unlocated_offset') + 30), unlocated_total: unlocated.length };
}

export function analytics(rows: ConversationComment[], cases: DemoCase[], p: URLSearchParams): AnalyticsOverview {
  const captures = rows.filter(row => inPeriod(p, row.time));
  const facebookPosts = new Set(posts.filter(post => post.source === 'Facebook').map(post => post.id));
  const facebook = captures.filter(row => facebookPosts.has(row.post_id));
  const stored = cases.filter(item => inPeriod(p, item.date_time));
  const liveCases = stored.filter(item => !item.duplicate_of);
  const active = liveCases.filter(item => ['Pendiente', 'Nuevo', 'En Gestión'].includes(item.status));
  const statuses = counts(liveCases, item => item.status);
  const reportPosts = posts.filter(post => inPeriod(p, post.published_at));
  const channels = ['Facebook', 'Instagram'].map(source => {
    const sourcePosts = reportPosts.filter(post => post.source === source);
    return { source, posts: sourcePosts.length, captured_comments: source === 'Facebook' ? facebook.length : captures.length - facebook.length,
      reported_comments: sourcePosts.reduce((n, post) => n + (post.reported_comments ?? 0), 0), reported_unknown_posts: 0 };
  });
  const group = breakdown(facebook);
  const points = territorial(captures, liveCases, new URLSearchParams()).items;
  return {
    generated_at: sampleDate(), data_updated_at: posts[0].published_at, scope: 'Todas las cifras de este panel son datos simulados para la demostración.',
    period: { date_from: p.get('date_from'), date_to: p.get('date_to'), comment_basis: 'Fecha del comentario', case_basis: 'Fecha de registro', publication_basis: 'Fecha de publicación' },
    timeline: timeline(facebook),
    cases: { stored: stored.length, total: liveCases.length, duplicates_excluded: stored.length - liveCases.length, open: active.length,
      pending: (statuses.Pendiente ?? 0) + (statuses.Nuevo ?? 0), in_progress: statuses['En Gestión'] ?? 0, resolved: statuses.Resuelto ?? 0,
      no_request: statuses['No requiere gestión'] ?? 0, critical_open: active.filter(item => ['Alta', 'Crítica'].includes(item.priority)).length,
      priority_open: active.filter(item => item.priority_action).length, source_needs_review: liveCases.filter(item => item.provenance_status === 'needs_review').length,
      statuses, priorities: counts(liveCases, item => item.priority), categories: counts(liveCases, item => item.category),
      emotions: counts(liveCases, item => item.sentiment), channels: counts(liveCases, item => item.source), departments: counts(liveCases, item => item.assigned_department || 'Sin asignar') },
    capture: { posts: reportPosts.length, captured_comments: captures.length, reported_comments: channels.reduce((n, channel) => n + channel.reported_comments, 0),
      reported_unknown_posts: 0, posts_without_capture: 0, unreadable_captures: 0, channels,
      top_terms: Object.entries(counts(captures, row => row.topic)).map(([term, count]) => ({ term, count })).sort((a, b) => b.count - a.count) },
    contextual: { source: 'Facebook', captured_text_comments: facebook.length - group.emoji_only - group.symbols_only,
      analyzed: facebook.filter(row => row.status === 'analyzed').length, pending: group.pending, review: group.uncertain,
      usable: group.support + group.criticism + group.mixed + group.neutral, stances: counts(facebook, row => row.stance), emoji_only: group.emoji_only, symbols_only: group.symbols_only },
    territorial: { stored: points.length, traceable_rows: points.length, captured_mentions: points.length, excluded_rows: 0, exact_coordinates_verified: 0,
      locations: Object.entries(counts(points, item => item.neighborhood)).map(([location, mentions]) => ({ location, mentions })).sort((a, b) => b.mentions - a.mentions) },
    response_time: { average_hours: liveCases.some(item => item.status === 'Resuelto') ? 28.4 : null, reason: 'Tiempo promedio simulado en los expedientes resueltos.' },
  };
}

export function selectPosts(rows: MonitoredPostSummary[], p: URLSearchParams) {
  return rows.filter(post => selected(p.get('network'), post.source) && inPeriod(p, post.published_at)
    && (p.get('cases_only') !== 'true' || post.cases_count > 0) && matches(p.get('search'), post.title, post.message));
}
