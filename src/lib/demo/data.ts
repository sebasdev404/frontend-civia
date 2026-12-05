import type { AuthUser } from '@/lib/session';
import type { ConsolidatedCaseSummary, ConversationComment, MonitoredPostSummary, RegionalNews } from '@/lib/api/client';

export const DEMO_NAME = 'Administración demo';
export const DEMO_EMAIL = 'demo@orden-neiva.example';
export const day = 86_400_000;
const today = Date.now();
export const sampleDate = (daysAgo = 0) => new Date(today - daysAgo * day).toISOString();

export const locations = [
  { neighborhood: 'Cándido Leguízamo', zone: 'Comuna 1', lat: 2.9597, lng: -75.2949 },
  { neighborhood: 'Las Granjas', zone: 'Comuna 2', lat: 2.9485, lng: -75.2807 },
  { neighborhood: 'Centro', zone: 'Comuna 4', lat: 2.9291, lng: -75.2887 },
  { neighborhood: 'Los Guaduales', zone: 'Comuna 5', lat: 2.9317, lng: -75.2635 },
  { neighborhood: 'Timanco', zone: 'Comuna 6', lat: 2.9064, lng: -75.2869 },
  { neighborhood: 'San Martín', zone: 'Comuna 7', lat: 2.9155, lng: -75.2695 },
  { neighborhood: 'Las Palmas', zone: 'Comuna 10', lat: 2.9541, lng: -75.2482 },
  { neighborhood: 'El Jardín', zone: 'Comuna 5', lat: 2.9417, lng: -75.2674 },
];

const subjects = [
  { category: 'Infraestructura', title: 'Revisión del alumbrado en', report: 'Hay dos luminarias apagadas en el cruce principal', team: 'Infraestructura' },
  { category: 'Movilidad', title: 'Cruces seguros para peatones en', report: 'La señalización del cruce escolar necesita pintura', team: 'Movilidad' },
  { category: 'Medio ambiente', title: 'Jornada de recuperación de zonas verdes en', report: 'Solicitamos poda y recuperación del sendero del parque', team: 'Medio Ambiente' },
  { category: 'Seguridad', title: 'Recorrido preventivo con vecinos de', report: 'Pedimos un recorrido preventivo al cierre de la jornada', team: 'Convivencia' },
  { category: 'Servicios públicos', title: 'Seguimiento a la recolección en', report: 'El punto de recolección requiere revisar las frecuencias', team: 'Servicios Públicos' },
  { category: 'Gestión pública', title: 'Encuentro vecinal de seguimiento en', report: 'Queremos conocer el cronograma actualizado de atención', team: 'Participación Ciudadana' },
  { category: 'Espacio público', title: 'Accesibilidad de andenes en', report: 'Hay que revisar la rampa del acceso peatonal', team: 'Planeación' },
];

export type DemoAccount = AuthUser & { account_revision: string; welcome_email_status?: string; welcome_email_detail?: string };
export const accounts: DemoAccount[] = [
  { id: 'demo-admin', full_name: DEMO_NAME, email: DEMO_EMAIL, role: 'ADMIN', department: 'Dirección de la plataforma', is_active: true, created_at: sampleDate(110), account_revision: 'demo-1' },
  ...([
    ['Equipo de despacho', 'despacho', 'ALCALDE', 'Despacho'],
    ['Equipo de atención', 'atencion', 'SECRETARIO', 'Atención ciudadana'],
    ['Operación territorial', 'territorio', 'OPERADOR', 'Trabajo territorial'],
    ['Apoyo documental', 'archivo', 'OPERADOR', 'Archivo'],
  ] as const).map(([full_name, alias, role, department], index) => ({
    id: `demo-${alias}`, full_name, email: `${alias}@orden-neiva.example`, role, department,
    is_active: index !== 3, created_at: sampleDate(104 - index * 7), account_revision: 'demo-1',
    welcome_email_status: index === 3 ? 'queued' : 'delivered',
    welcome_email_detail: 'Estado de correo simulado.',
  })),
];

const discussion = [
  ['support', 'Poder o fortaleza', 'agreement', 'Gracias por visibilizar lo que pasa. Apoyo el recorrido de seguimiento.'],
  ['neutral', 'Neutral', 'request', '¿Pueden compartir la fecha de la próxima reunión comunitaria?'],
  ['criticism', 'Enojo o ira', 'management', 'Esperábamos un cronograma con fechas. El anuncio no responde a esa solicitud.'],
  ['support', 'Alegría', 'recognition', 'Qué bueno que escuchen a la comunidad y publiquen los avances. 👍'],
  ['mixed', 'Paz o tranquilidad', 'management', 'Me parece útil la visita, aunque falta decir quién hará el seguimiento.'],
  ['neutral', 'Neutral', 'local_problem', 'Vivo cerca del parque y puedo orientar al equipo en el recorrido.'],
  ['criticism', 'Tristeza', 'management', 'Nos preocupa que el compromiso quede otra vez para el próximo mes.'],
  ['support', 'Paz o tranquilidad', 'agreement', 'De acuerdo con revisar primero los puntos que menciona la comunidad.'],
  ['unclear', 'No determinada', 'other', 'Seguro que esta vez sí… queda por ver.'],
  ['neutral', 'Neutral', 'other', '¿Dónde está la información con el horario de atención?'],
  ['support', 'Alegría', 'recognition', 'Gracias por explicar los pasos y escuchar los comentarios de la reunión.'],
  ['criticism', 'Miedo', 'management', 'El problema del cruce sigue presente y hace falta un plan claro.'],
] as const;

export const topics = Object.fromEntries(discussion.map(([, , narrative]) => [narrative, ({
  agreement: 'Respaldo a la denuncia', request: 'Peticiones ciudadanas', management: 'Cuestionamientos a la gestión',
  recognition: 'Reconocimiento a Johan', local_problem: 'Problemas de Neiva', other: 'Otros temas',
})[narrative]]));

const series = Array.from({ length: 48 }, (_, index) => {
  const place = locations[(index + Math.floor(index / 8)) % locations.length];
  const subject = subjects[(index + Math.floor(index / 6)) % subjects.length];
  const date = sampleDate(1 + index * 2);
  const id = `demo-post-${index + 1}`;
  const network = index % 5 === 4 ? 'Instagram' : 'Facebook';
  const title = `${subject.title} ${place.neighborhood}`;
  const message = `Ejemplo de publicación sobre ${subject.category.toLowerCase()} en ${place.neighborhood}. Se propone revisar los puntos reportados y compartir el cronograma con la comunidad.`;
  const captured = 26 + (index * 11) % 39;
  const post: MonitoredPostSummary = {
    id, title, message, source: network, cover_image: null, thumbnail_url: null,
    media_type: index % 4 === 0 ? 'video' : 'text', published_at: date, month_key: date.slice(0, 7), permalink_url: null,
    total_comments: captured + 4 + (index % 11), reported_comments: captured + 4 + (index % 11), captured_comments: captured,
    cases_count: index % 7 === 6 ? 0 : 3, likes_count: 74 + (index * 43) % 640, reactions_count: 100 + (index * 61) % 850,
    views_count: index % 4 === 0 ? 1400 + (index * 283) % 4300 : null, shares_count: 5 + (index * 7) % 60,
    metrics_status: 'available', metrics_updated_at: date, metrics_detail: 'Interacciones simuladas para la demostración.',
  };

  const comments: ConversationComment[] = Array.from({ length: captured }, (_, j) => {
    const sample = discussion[(j + index * 5) % discussion.length];
    const emoji = j > 2 && (j + index) % 17 === 0;
    const signs = !emoji && j > 2 && (j + index) % 37 === 0;
    const pending = !emoji && !signs && j > 2 && (j + index) % 23 === 0;
    const page = j > 2 && !emoji && !signs && j % 13 === 0;
    const stance = emoji || signs || pending ? null : page ? 'neutral' : sample[0];
    const author = page ? 'Página demo' : `Participante ${String((index * 17 + j * 7) % 184 + 1).padStart(3, '0')}`;
    const content = j < 3 ? `${subject.report} en ${place.neighborhood}. ¿Lo pueden revisar?`
      : emoji ? '👏💚' : signs ? '¿…?' : page ? 'Gracias por participar. El equipo de atención incluirá el punto en el seguimiento.' : sample[3];
    return {
      id: `${id}-comment-${j + 1}`, post_id: id, post_title: title, post_url: null, author,
      content, time: j === 25 && index % 10 === 0 ? null : sampleDate(index * 2 + j % 3), parent: page ? '¿Hay fecha para el seguimiento?' : null,
      audience: page ? 'page' : 'public', permalink_url: null, context_source: 'post_text',
      stance: j < 3 ? 'neutral' : stance, emotion: pending || signs ? 'Sin análisis emocional' : emoji ? 'Alegría' : j < 3 || page ? 'Neutral' : sample[1],
      target: page ? 'Comunidad' : 'Tema de la publicación', topic: subject.category,
      narrative: j < 3 ? 'request' : sample[2], narrative_label: topics[j < 3 ? 'request' : sample[2]],
      confidence: pending || signs ? 0 : 0.73 + ((index + j) % 23) / 100,
      explanation: 'Interpretación simulada del texto y su contexto de publicación.',
      needs_review: stance === 'unclear' || pending,
      status: pending ? 'pending' : emoji || signs ? 'not_applicable' : 'analyzed',
      content_kind: emoji ? 'emoji_only' : signs ? 'symbols_only' : content.includes('👍') ? 'text_with_emoji' : 'text',
      review_reason: pending ? 'pending_analysis' : stance === 'unclear' ? 'ambiguous_stance' : null,
    };
  });
  return { post, comments, place, subject };
});

export const posts = series.map(({post}) => post);
export const conversation = series.filter(({post}) => post.source === 'Facebook').flatMap(({comments}) => comments);
export const allComments = series.flatMap(({comments}) => comments);
export const postById = new Map(series.map(item => [item.post.id, item]));

export interface DemoCase extends ConsolidatedCaseSummary {
  workflow_revision: string;
  public_response?: string;
  internal_notes?: string;
  resolution_note?: string;
  resolved_by?: string;
  registrations: { id: string; number: string; institution: string; issued_on: string; evidence_reference: string; reason: string; status: string; created_at: string }[];
  workflow_events: { id: string; event_type: string; actor_id: string; actor_name: string; created_at: string; note: string; evidence_reference?: string }[];
}

const statusList = ['Pendiente', 'En Gestión', 'Pendiente', 'Resuelto', 'Pendiente', 'En Gestión', 'No requiere gestión'];
const priorities = ['Alta', 'Media', 'Media', 'Baja', 'Crítica', 'Baja', 'Media'];
export const cases: DemoCase[] = series.flatMap(({ post, comments, place, subject }, index) =>
  comments.slice(0, post.cases_count).map((comment, j) => {
    const status = statusList[(index + j * 3) % statusList.length];
    const caseId = `DEMO-${String(index * 3 + j + 1).padStart(3, '0')}`;
    return {
      id: caseId, author: comment.author, title: `${subject.category} · ${place.neighborhood}`,
      content: comment.content, category: subject.category, priority: priorities[(index + j) % priorities.length],
      source: post.source, sentiment: ['Enojo o ira', 'Miedo', 'Paz o tranquilidad', 'Neutral'][index % 4],
      location: place.neighborhood, date_time: comment.time!, status,
      media_type: null, image_url: null, thumbnail_url: null, media_available: false,
      institutional_radicado: null, assigned_department: status === 'Pendiente' ? null : subject.team,
      assigned_to: status === 'Pendiente' ? null : 'Equipo demo', priority_action: index % 8 === 0 && j === 0,
      comments_count: 1, post_id: post.id, post_title: post.title, post_message: post.message,
      post_permalink_url: null, comment_id: comment.id, comment_url: null, source_status: 'post_available',
      impact_if_solved: 'Facilita la atención de la situación descrita por la comunidad.',
      impact_if_ignored: 'La situación podría repetirse y requerir nuevos reportes.',
      workflow_revision: 'demo-1', registrations: [],
      workflow_events: status === 'Pendiente' ? [] : [{ id: `${caseId}-event`, event_type: status === 'Resuelto' ? 'resolved' : 'assigned',
        actor_id: 'demo-admin', actor_name: DEMO_NAME, created_at: comment.time!, note: 'Actuación de ejemplo registrada para la demostración.' }],
      ...(status === 'Resuelto' ? { resolution_note: 'Atención simulada y seguimiento documentado.', resolved_by: DEMO_NAME } : {}),
    };
  }),
);

export const citizens = Array.from(new Set(cases.map(item => item.author))).map((name, index) => {
  const linked = cases.filter(item => item.author === name);
  const place = locations.find(location => location.neighborhood === linked[0].location)!;
  const exampleBot = index % 21 === 13;
  return {
    id: `demo-contact-${index + 1}`, name, handle: `@contacto_demo_${index + 1}`, neighborhood: place.neighborhood, zone: place.zone,
    total_reports: linked.length, phone: null as string | null, followers_count: (index * 17) % 800, following_count: 35 + (index * 21) % 320,
    account_created_at: index % 5 === 0 ? 'Hace 6 meses' : 'Hace 3 años', user_type: exampleBot ? 'Bot' : ['Sin clasificar', 'Positivo', 'Negativo', 'Sin clasificar'][index % 4],
    bot_probability: exampleBot ? 0.91 : 0, channel: linked[0].source, sentiment_tendency: linked[0].sentiment, notes: 'Perfil ficticio de demostración.',
    contact_origin: 'otro', origin_observation: 'Contacto simulado a partir de un reporte de ejemplo.', has_source_data: false,
  };
});

export const news = series.slice(0, 18).map(({post, subject, place}, index): RegionalNews => ({
  id: `demo-news-${index + 1}`, source_id: index % 2 ? 'demo-local-news' : 'demo-neighborhood-news',
  source_name: index % 2 ? 'Boletín local demo' : 'Red de barrios demo',
  title: post.title, message: post.message ?? '', published_at: post.published_at, url: null, cover_image: null,
  analysis: index % 11 === 0 ? null : { priority: index % 3 === 0 ? 'Alta' : index % 3 === 1 ? 'Media' : 'Baja',
    territory: 'Neiva', topic: subject.category, summary: `Noticia ficticia sobre ${subject.category.toLowerCase()} en ${place.neighborhood}.`,
    reason: 'La ubicación y el tema se incluyeron en este ejemplo para probar filtros.', place: place.neighborhood,
    confidence: 0.91, needs_review: index % 9 === 0 },
}));
