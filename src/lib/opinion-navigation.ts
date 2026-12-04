import { type DateRange, EMPTY_RANGE, monthRange, periodParams } from './periods';
import type { ConversationAudience } from './api/client';

export interface OpinionScope {
  postId: string;
  month: string;
  range: DateRange;
}

export const commentCategories = {
  all: { label: 'Todos los comentarios', title: 'Comentarios de Facebook', description: 'Comentarios capturados para el período y la publicación elegidos.' },
  support: { label: 'A favor de Johan', title: 'Comentarios a favor de Johan', description: 'Respaldan a Johan o el argumento que plantea.' },
  criticism: { label: 'Críticas a Johan', title: 'Comentarios críticos de Johan', description: 'Cuestionan a Johan o el argumento que plantea.' },
  mixed: { label: 'Postura mixta', title: 'Comentarios con postura mixta', description: 'Expresan tanto respaldo como crítica frente a Johan o su argumento.' },
  neutral: { label: 'Sin postura', title: 'Comentarios sin postura', description: 'Texto que se puede interpretar y carece de respaldo o reproche hacia Johan.' },
  review: { label: 'Por revisar', title: 'Comentarios por revisar', description: 'Incluye comentarios pendientes de análisis y resultados que requieren revisión.' },
  pending: { label: 'Sin analizar', title: 'Comentarios sin analizar', description: 'Comentarios de texto que esperan un análisis contextual.' },
  uncertain: { label: 'Análisis por revisar', title: 'Análisis por revisar', description: 'Comentarios analizados cuyo resultado aún requiere revisión.' },
  unclear: { label: 'Postura ambigua', title: 'Comentarios con postura ambigua', description: 'La postura depende de referencias, contexto o ironía con interpretación incierta.' },
  implicit_stance: { label: 'Posible postura implícita', title: 'Comentarios con posible postura implícita', description: 'El análisis registró una postura neutral junto con indicios de apoyo o reproche hacia Johan. Revisa el comentario y su contexto.' },
  emoji_only: { label: 'Solo emojis', title: 'Comentarios de solo emojis', description: 'Interacciones de emojis sin texto, con la postura sin asignar.' },
  text_with_emoji: { label: 'Texto con emojis', title: 'Comentarios de texto con emojis', description: 'La interpretación toma en cuenta el texto del comentario y sus emojis.' },
  symbols_only: { label: 'Solo signos o símbolos', title: 'Comentarios de solo signos o símbolos', description: 'Interacciones de signos o símbolos sin texto, con la postura sin asignar.' },
  undated: { label: 'Sin fecha', title: 'Comentarios sin fecha', description: 'Comentarios históricos cuya fecha no se pudo interpretar. Se conservan en el conteo del histórico.' },
} as const;

export type CommentCategory = keyof typeof commentCategories;

export const audienceLabels = { all: 'Todas las cuentas', public: 'Público', page: 'Página de Johan' } as const;

export const opinionContextLabels: Record<string, string> = {
  transcript: 'Transcripción aportada', summary: 'Resumen aportado', post_text: 'Texto de la publicación',
  missing: 'Video sin transcripción; se usa el texto disponible',
};

export interface OpinionCommentFilters {
  category?: CommentCategory;
  audience?: ConversationAudience | 'all';
  topic?: string;
  narrative?: string;
  search?: string;
  page?: number;
  size?: number;
}

function validDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return '';
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : '';
}

export function readOpinionScope(query: Pick<URLSearchParams, 'get'>): OpinionScope {
  const requestedMonth = query.get('month') ?? '';
  const month = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(requestedMonth) ? requestedMonth : 'all';
  const date_from = validDate(query.get('date_from'));
  const date_to = validDate(query.get('date_to'));
  const validRange = (date_from || date_to) && (!date_from || !date_to || date_from <= date_to);
  return { postId: query.get('post')?.slice(0, 150) ?? '', month, range: validRange ? { date_from, date_to } : monthRange(month) };
}

export function readCommentFilters(query: Pick<URLSearchParams, 'get'>): Required<OpinionCommentFilters> {
  const key = query.get('categoria') ?? 'all';
  const audience = query.get('audiencia');
  const size = Number(query.get('size'));
  const page = Number(query.get('page'));
  return {
    category: Object.hasOwn(commentCategories, key) ? key as CommentCategory : 'all',
    audience: audience === 'public' || audience === 'page' ? audience : 'all',
    topic: query.get('tema')?.slice(0, 150) ?? '',
    narrative: query.get('argumento')?.slice(0, 150) ?? '',
    search: query.get('q')?.slice(0, 200).trim() ?? '',
    page: Number.isSafeInteger(page) && page > 0 && page <= Number.MAX_SAFE_INTEGER / 20 ? page : 1,
    size: [5, 10, 20].includes(size) ? size : 5,
  };
}

function scopeParams({ postId, range, month }: OpinionScope) {
  const params = periodParams(range);
  if (month !== 'all') params.set('month', month);
  if (postId) params.set('post', postId);
  return params;
}

function url(path: string, params: URLSearchParams) {
  return params.size ? `${path}?${params}` : path;
}

export function opinionHref(scope: OpinionScope = { postId: '', month: 'all', range: EMPTY_RANGE }) {
  return url('/opinion', scopeParams(scope));
}

export function opinionCommentsHref(scope: OpinionScope, filters: OpinionCommentFilters = {}) {
  const params = scopeParams(scope);
  if (filters.category && filters.category !== 'all') params.set('categoria', filters.category);
  if (filters.audience && filters.audience !== 'all') params.set('audiencia', filters.audience);
  if (filters.topic) params.set('tema', filters.topic);
  if (filters.narrative) params.set('argumento', filters.narrative);
  if (filters.search) params.set('q', filters.search);
  if (filters.page && filters.page !== 1) params.set('page', String(filters.page));
  if (filters.size && filters.size !== 5) params.set('size', String(filters.size));
  return url('/opinion/comentarios', params);
}

export function opinionApiParams(scope: OpinionScope, filters: OpinionCommentFilters = {}) {
  const size = filters.size ?? 1;
  const params = periodParams(scope.range);
  params.set('month', scope.month);
  params.set('offset', String(((filters.page ?? 1) - 1) * size));
  params.set('limit', String(size));
  if (scope.postId) params.set('post_id', scope.postId);
  if (filters.category && filters.category !== 'all') params.set('stance', filters.category);
  if (filters.audience && filters.audience !== 'all') params.set('audience', filters.audience);
  if (filters.topic) params.set('topic', filters.topic);
  if (filters.narrative) params.set('narrative', filters.narrative);
  if (filters.topic || filters.narrative) params.set('classified_only', 'true');
  if (filters.search) params.set('search', filters.search);
  return params;
}
