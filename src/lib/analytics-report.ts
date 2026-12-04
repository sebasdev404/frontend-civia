import { type AnalyticsOverview, rankedCounts, snapshotDate } from './analytics';

export interface ReportRow { section: string; label: string; value: string | number; note: string }

export interface ReportChart {
  id: 'activity' | 'cases' | 'channels' | 'territory';
  title: string;
  note: string;
  totalLabel: string;
  total: number | null;
  color: 'blue' | 'teal' | 'amber' | 'violet';
  rows: { label: string; value: number }[];
}

const reportDate = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeZone: 'UTC' });

function formatDate(date: string) {
  return reportDate.format(new Date(`${date}T00:00:00Z`));
}

export function reportPeriod(period: Pick<NonNullable<AnalyticsOverview['period']>, 'date_from' | 'date_to'> | undefined) {
  const start = period?.date_from;
  const end = period?.date_to;
  if (start && end) return start === end ? formatDate(start) : `${formatDate(start)} a ${formatDate(end)}`;
  if (start) return `Desde ${formatDate(start)}`;
  if (end) return `Hasta ${formatDate(end)}`;
  return 'Histórico almacenado';
}

export function reportOverview(data: AnalyticsOverview) {
  const weeks = data.timeline?.weekly ?? [];
  const cards = [
    { label: 'Expedientes en bandeja', value: data.cases.total, note: 'Sin duplicados consolidados', color: 'blue' },
    { label: 'Abiertos de alta prioridad', value: data.cases.critical_open, note: 'Prioridad alta o crítica', color: 'amber' },
    { label: 'Comentarios capturados', value: data.capture.captured_comments, note: 'IDs únicos por publicación', color: 'teal' },
    { label: 'Menciones territoriales', value: data.territorial.captured_mentions, note: 'Referencias con respaldo textual', color: 'violet' },
  ] as const;

  const charts: ReportChart[] = [
    {
      id: 'activity',
      title: 'Actividad semanal en Facebook',
      note: 'Hasta 8 semanas recientes con captura en el período. Cada fecha indica el lunes de esa semana.',
      totalLabel: 'Total de comentarios con fecha',
      total: data.timeline ? weeks.reduce((sum, row) => sum + row.comments, 0) : null,
      color: 'blue',
      rows: weeks.slice(-8).map(row => ({ label: formatDate(row.date), value: row.comments })),
    },
    {
      id: 'cases',
      title: 'Estado actual de los expedientes',
      note: 'Hasta 6 estados con mayor número de expedientes en bandeja.',
      totalLabel: 'Total de expedientes en bandeja',
      total: data.cases.total,
      color: 'amber',
      rows: rankedCounts(data.cases.statuses).slice(0, 6).map(([label, value]) => ({ label, value })),
    },
    {
      id: 'channels',
      title: 'Comentarios capturados por red',
      note: 'Hasta 6 redes con mayor captura, incluidas las respuestas disponibles.',
      totalLabel: 'Total capturado en todas las redes',
      total: data.capture.captured_comments,
      color: 'teal',
      rows: data.capture.channels
        .map(row => ({ label: row.source, value: row.captured_comments }))
        .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'es-CO'))
        .slice(0, 6),
    },
    {
      id: 'territory',
      title: 'Lugares más mencionados',
      note: 'Hasta 6 lugares según la frecuencia de menciones. La ubicación es aproximada.',
      totalLabel: 'Total de menciones territoriales',
      total: data.territorial.captured_mentions,
      color: 'violet',
      rows: data.territorial.locations.slice(0, 6).map(row => ({ label: row.location, value: row.mentions })),
    },
  ];

  return { period: reportPeriod(data.period), cards, charts };
}

export function reportRows(data: AnalyticsOverview): ReportRow[] {
  const rows: ReportRow[] = [];
  const add = (section: string, label: string, value: string | number, note = '') => rows.push({ section, label, value, note });
  add('Alcance y fechas', 'Período', reportPeriod(data.period), data.scope);
  add('Alcance y fechas', 'Consulta', snapshotDate(data.generated_at), 'Zona horaria de Colombia.');
  add('Alcance y fechas', 'Última modificación registrada', snapshotDate(data.data_updated_at), 'Fecha del último cambio registrado en el histórico.');
  add('Alcance y fechas', 'Expedientes sin fecha interpretable', data.cases.unknown_dates ?? 'No disponible', 'El conteo corresponde al histórico. Estos expedientes quedan fuera de los rangos con fechas.');
  add('Expedientes', 'Guardados', data.cases.stored);
  add('Expedientes', 'En bandeja', data.cases.total, 'Se excluyen duplicados consolidados. Los estados registrados están sujetos a revisión.');
  add('Expedientes', 'Duplicados consolidados excluidos', data.cases.duplicates_excluded);
  add('Expedientes', 'Pendientes o en gestión', data.cases.open);
  add('Expedientes', 'Abiertos con prioridad Alta o Crítica', data.cases.critical_open);
  add('Expedientes', 'Origen señalado para revisión', data.cases.source_needs_review);
  for (const [label, value] of rankedCounts(data.cases.statuses)) add('Estados actuales de expedientes', label, value);
  for (const [label, value] of rankedCounts(data.cases.categories)) add('Categorías de expedientes', label, value);
  for (const [label, value] of rankedCounts(data.cases.departments)) add('Dependencia registrada', label, value, 'Asignación histórica sujeta a revisión.');
  add('Captura', 'Publicaciones', data.capture.posts, 'Cada red conserva su registro de publicación.');
  add('Captura', 'Comentarios capturados', data.capture.captured_comments, 'IDs únicos dentro de cada publicación, incluidas respuestas.');
  add('Captura', 'Comentarios reportados guardados', data.capture.reported_comments, 'Puede diferir de la captura por respuestas, disponibilidad y fecha.');
  add('Cobertura', 'Publicaciones sin captura guardada', data.capture.posts_without_capture);
  add('Cobertura', 'Capturas no legibles', data.capture.unreadable_captures);
  add('Cobertura', 'Publicaciones sin conteo reportado', data.capture.reported_unknown_posts);
  for (const row of data.capture.channels) {
    add('Redes', `${row.source}: publicaciones`, row.posts);
    add('Redes', `${row.source}: comentarios capturados`, row.captured_comments);
    add('Redes', `${row.source}: comentarios reportados guardados`, row.reported_comments);
    add('Redes', `${row.source}: publicaciones sin conteo reportado`, row.reported_unknown_posts);
  }
  add('Contexto Facebook', 'Comentarios con texto', data.contextual.captured_text_comments);
  if (data.contextual.emoji_only != null) add('Contexto Facebook', 'Comentarios de solo emojis', data.contextual.emoji_only, 'Interacciones sin postura asignada.');
  if (data.contextual.symbols_only != null) add('Contexto Facebook', 'Comentarios de solo signos o símbolos', data.contextual.symbols_only, 'Interacciones sin postura asignada.');
  add('Contexto Facebook', 'Análisis vigentes', data.contextual.analyzed);
  add('Contexto Facebook', 'Pendientes de contexto o análisis', data.contextual.pending);
  add('Contexto Facebook', 'Por revisar, incluidos los pendientes', data.contextual.review);
  add('Contexto Facebook', 'Análisis vigentes sin señal de revisión', data.contextual.usable);
  add('Contexto Facebook', 'A favor de Johan', data.contextual.stances.support ?? 0, 'Solo análisis vigentes sin señal de revisión.');
  add('Contexto Facebook', 'Críticas a Johan', data.contextual.stances.criticism ?? 0, 'Solo análisis vigentes sin señal de revisión.');
  add('Contexto Facebook', 'Posturas mixtas', data.contextual.stances.mixed ?? 0);
  add('Contexto Facebook', 'Posturas neutrales', data.contextual.stances.neutral ?? 0);
  add('Territorio', 'Referencias únicas de comentario y lugar', data.territorial.captured_mentions, 'Menciones textuales; ubicaciones aproximadas. No son incidentes confirmados.');
  add('Territorio', 'Coordenadas exactas verificadas', data.territorial.exact_coordinates_verified);
  for (const row of data.territorial.locations) add('Lugares mencionados (10 primeros)', row.location, row.mentions);
  add('Medición', 'Tiempo promedio de atención', data.response_time.average_hours == null ? 'No disponible' : `${data.response_time.average_hours} horas`, data.response_time.reason);
  return rows;
}

export function reportGroups(data: AnalyticsOverview) {
  const groups = new Map<string, ReportRow[]>();
  for (const row of reportRows(data)) {
    const group = groups.get(row.section);
    if (group) group.push(row);
    else groups.set(row.section, [row]);
  }
  return Array.from(groups, ([title, rows]) => ({ title, rows }));
}

export function reportCsv(data: AnalyticsOverview): string {
  const cell = (value: string | number) => {
    const raw = String(value);
    const safe = typeof value === 'string' && /^[\s]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  return '\uFEFF' + [['Sección', 'Indicador', 'Valor', 'Definición'], ...reportRows(data).map(row => [row.section, row.label, row.value, row.note])].map(row => row.map(cell).join(';')).join('\r\n');
}
