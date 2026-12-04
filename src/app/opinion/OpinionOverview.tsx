import { ArrowRight, MessageCircle, MessagesSquare, Smile, ThumbsDown, ThumbsUp, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { type ConversationOverview, type ConversationStance } from '@/lib/api/client';
import { type DateRange } from '@/lib/periods';
import { type OpinionScope, opinionCommentsHref } from '@/lib/opinion-navigation';
import { metric } from '@/lib/analytics';
import { contentLabels, reviewLabels, stanceLabels } from '@/components/ui/ConversationBadge';
import WeeklyActivityChart from '@/components/analytics/WeeklyActivityChart';
import { ComparisonTotal } from '@/components/analytics/ComparisonTotal';
import dashboard from '@/components/analytics/AnalyticsDashboard.module.scss';
import styles from './opinion.module.scss';
import OpinionBalance from './OpinionBalance';

const stanceColors = { support: 'teal', criticism: 'rose', mixed: 'violet', neutral: 'blue', unclear: 'amber' } as const;
const percent = new Intl.NumberFormat('es-CO', { style: 'percent', maximumFractionDigits: 1 });

interface Props {
  data: ConversationOverview;
  scope: OpinionScope;
  loading: boolean;
  onPeriodChange: (range: DateRange) => void;
}

export default function OpinionOverview({ data, scope, loading, onPeriodChange }: Props) {
  const { range } = scope;
  const { summary } = data;
  const formats = summary.content_kinds ?? {};
  const reasons = summary.review_reasons ?? {};
  const cards = [
    { title: 'Comentarios capturados', value: summary.captured, detail: 'Por período y publicación', filter: 'all', color: 'blue', icon: MessagesSquare },
    { title: 'A favor de Johan', value: summary.analyzed ? summary.stances.support ?? 0 : null, detail: 'Apoyos de todas las cuentas', filter: 'support', color: 'teal', icon: ThumbsUp },
    { title: 'Críticas a Johan', value: summary.analyzed ? summary.stances.criticism ?? 0 : null, detail: 'Críticas de todas las cuentas', filter: 'criticism', color: 'rose', icon: ThumbsDown },
    { title: 'Sin postura', value: summary.analyzed ? summary.stances.neutral ?? 0 : null, detail: 'Texto sin respaldo ni reproche', filter: 'neutral', color: 'violet', icon: MessageCircle },
    { title: 'Por revisar', value: summary.review, detail: `${metric(summary.pending)} sin analizar · ${metric(summary.uncertain)} análisis dudosos`, filter: 'review', color: 'amber', icon: TriangleAlert },
    { title: 'Solo emojis', value: summary.content_kinds ? formats.emoji_only ?? 0 : null, detail: 'Interacciones sin postura asignada', filter: 'emoji_only', color: 'blue', icon: Smile },
  ] as const;
  const classified = Object.entries(summary.stances) as [ConversationStance, number][];
  const usable = classified.reduce((total, [, count]) => total + count, 0);
  const topics = data.themes.slice(0, 5);
  const maxTheme = Math.max(1, ...topics.map(row => row.count));

  return <div className={styles.overview} aria-busy={loading}>
    {!loading && summary.audience_breakdown && <OpinionBalance scope={scope} breakdown={summary.audience_breakdown}
      implicitCount={reasons.implicit_stance ?? 0} undatedCount={data.period?.unknown_dates ?? 0} />}
    <div className={`${dashboard.kpis} ${styles.metricGrid}`} role="group" aria-label="Cifras principales de opinión">
      {cards.map(({ title, value, detail, filter, color, icon: Icon }) => <Link
        key={title} className={`${dashboard.kpi} ${styles.metric}`} data-color={color}
        href={opinionCommentsHref(scope, { category: filter })} prefetch={false}
        aria-label={`Ver comentarios de la categoría ${title}`}
      >
        <span className={styles.metricLabel}><Icon size={17} aria-hidden="true" />{title}</span>
        <strong>{loading ? '…' : metric(value)}</strong>
        <small>{detail}</small>
        <span className={styles.metricAction}>Ver comentarios <ArrowRight size={14} aria-hidden="true" /></span>
      </Link>)}
    </div>

    {!loading && <div className={dashboard.chartGrid}>
      <WeeklyActivityChart key={`${range.date_from}/${range.date_to}`} weeks={data.timeline?.weekly} range={range} detailHref="#opinion-actividad" onPeriodChange={onPeriodChange} />

      <section className={dashboard.chart}>
        <h2>Distribución de posturas</h2>
        <ComparisonTotal label="Total de posturas clasificadas" value={usable} />
        {usable ? <ul className={styles.distribution}>
          {Object.entries(stanceLabels).filter(([key]) => key !== 'unclear').map(([key, label]) => {
            const category = key as ConversationStance;
            const count = summary.stances[category] ?? 0;
            return <li key={category} data-color={stanceColors[category]}>
              <Link href={opinionCommentsHref(scope, { category })} prefetch={false}>
                <span>{label}</span><strong>{metric(count)} · {percent.format(count / usable)}</strong>
                <span className={dashboard.barTrack} aria-hidden="true"><span style={{ width: `${count / usable * 100}%` }} /></span>
              </Link>
            </li>;
          })}
        </ul> : <p className={dashboard.empty}>Sin posturas clasificadas para esta selección.</p>}
        {summary.anger_in_support > 0 && <p className={styles.chartFootnote}>{metric(summary.anger_in_support)} apoyos expresan enojo. La emoción y la postura se registran por separado.</p>}
      </section>

      <section className={dashboard.chart}>
        <h2>Temas más frecuentes</h2>
        <ComparisonTotal label="Total de comentarios clasificados" value={usable} />
        <p>Hasta cinco temas y argumentos de comentarios con análisis vigente. Selecciona uno para ver los comentarios asociados.</p>
        {topics.length ? <ul className={styles.distribution}>
          {topics.map(row => {
            const key = `${row.topic}|${row.narrative}`;
            return <li key={key} data-color="violet">
              <Link href={opinionCommentsHref(scope, { topic: row.topic, narrative: row.narrative })} prefetch={false}>
                <span>{row.label}{row.topic !== row.label && <small>{row.topic}</small>}</span><strong>{metric(row.count)}</strong>
                <span className={dashboard.barTrack} aria-hidden="true"><span style={{ width: `${row.count / maxTheme * 100}%` }} /></span>
              </Link>
            </li>;
          })}
        </ul> : <p className={dashboard.empty}>Sin temas clasificados para esta selección.</p>}
        {data.themes.length > topics.length && <details className={styles.original}>
          <summary>Ver más temas</summary>
          <ul className={styles.distribution}>
            {data.themes.slice(topics.length).map(row => <li key={`${row.topic}|${row.narrative}`}>
              <Link href={opinionCommentsHref(scope, { topic: row.topic, narrative: row.narrative })} prefetch={false}>
                <span>{row.label}<small>{row.topic}</small></span><strong>{metric(row.count)}</strong>
              </Link>
            </li>)}
          </ul>
        </details>}
      </section>

      <section className={dashboard.chart}>
        <h2>Cobertura del análisis</h2>
        <p>Los análisis dudosos forman parte de los comentarios analizados. Los emojis sin texto y los signos se cuentan por separado.</p>
        <dl className={styles.coverageCounts}>
          <div><dt>Analizados</dt><dd>{metric(summary.analyzed)}</dd></div>
          <div><dt><Link href={opinionCommentsHref(scope, { category: 'pending' })} prefetch={false}>Sin analizar</Link></dt><dd>{metric(summary.pending)}</dd></div>
          <div><dt><Link href={opinionCommentsHref(scope, { category: 'uncertain' })} prefetch={false}>Análisis que necesitan revisión</Link></dt><dd>{metric(summary.uncertain)}</dd></div>
          {summary.content_kinds && <>
            {(['text_with_emoji', 'emoji_only', 'symbols_only'] as const).map(kind => <div key={kind}>
              <dt><Link href={opinionCommentsHref(scope, { category: kind })} prefetch={false}>{contentLabels[kind]}</Link></dt><dd>{metric(formats[kind] ?? 0)}</dd>
            </div>)}
          </>}
          <div><dt>Publicaciones sin resumen o transcripción</dt><dd>{metric(summary.posts_missing_context)}</dd></div>
          <div><dt>Comentarios reportados por Meta</dt><dd>{metric(summary.reported)}</dd></div>
        </dl>
        {summary.uncertain > 0 && summary.review_reasons && <details className={styles.original}>
          <summary>Desglose de análisis por revisar</summary>
          <dl className={styles.coverageCounts}>
            {([['ambiguous_stance', 'unclear'], ['implicit_stance', 'implicit_stance'], ['low_confidence', null], ['model_review', null]] as const).map(([reason, category]) => <div key={reason}>
              <dt>{category ? <Link href={opinionCommentsHref(scope, { category })} prefetch={false}>{reviewLabels[reason]}</Link> : reviewLabels[reason]}</dt><dd>{metric(reasons[reason] ?? 0)}</dd>
            </div>)}
          </dl>
        </details>}
        <p className={styles.chartFootnote}>Meta reporta conteos acumulados por publicación. La captura cuenta los comentarios recuperados.</p>
      </section>
    </div>}
  </div>;
}
