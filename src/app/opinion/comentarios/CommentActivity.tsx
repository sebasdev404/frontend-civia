'use client';

import { Fragment, useState } from 'react';
import { ArrowDown, ChevronLeft, ChevronRight } from 'lucide-react';
import dashboard from '@/components/analytics/AnalyticsDashboard.module.scss';
import { EmotionBadge } from '@/components/ui/EmotionBadge';
import { metric } from '@/lib/analytics';
import { reportPeriod } from '@/lib/analytics-report';
import { emotionColors, emotionNames, type EmotionCounts } from '@/lib/emotions';
import { endOfWeek, monthRange, type DateRange, type TemporalData } from '@/lib/periods';
import styles from './comentarios.module.scss';

type Unit = 'daily' | 'weekly' | 'monthly';
type Count = { date: string; comments: number; emotions?: EmotionCounts };

const dayLabel = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthLabel = new Intl.DateTimeFormat('es-CO', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const percentage = new Intl.NumberFormat('es-CO', { style: 'percent', maximumFractionDigits: 1 });
const pageSize = 8;

function addEmotionCounts(target: EmotionCounts, source?: EmotionCounts) {
  if (!source) return;
  for (const name of emotionNames) {
    const count = source[name];
    if (count) target[name] = (target[name] ?? 0) + count;
  }
}

function emotionBreakdown(counts?: EmotionCounts) {
  return emotionNames.flatMap(name => {
    const count = counts?.[name];
    return count ? [{ name, count }] : [];
  });
}

function monthlyCounts(daily: Count[]): Count[] {
  const months = new Map<string, Count & { emotions: EmotionCounts }>();
  for (const { date, comments, emotions } of daily) {
    const month = date.slice(0, 7) + '-01';
    const bucket = months.get(month) ?? { date: month, comments: 0, emotions: {} };
    bucket.comments += comments;
    addEmotionCounts(bucket.emotions, emotions);
    months.set(month, bucket);
  }
  return Array.from(months.values());
}

function periodBounds(date: string, unit: Unit, active: DateRange): DateRange {
  const lastDay = unit === 'weekly' ? endOfWeek(date) : unit === 'monthly' ? monthRange(date.slice(0, 7)).date_to : date;
  return {
    date_from: active.date_from > date ? active.date_from : date,
    date_to: active.date_to && active.date_to < lastDay ? active.date_to : lastDay,
  };
}

interface Props {
  timeline: TemporalData;
  total: number;
  range: DateRange;
  onPeriodChange: (range: DateRange) => void;
}

export default function CommentActivity({ timeline, total, range, onPeriodChange }: Props) {
  const [unit, setUnit] = useState<Unit>(range.date_from && range.date_from.slice(0, 7) === range.date_to.slice(0, 7) ? 'daily' : 'weekly');
  const [page, setPage] = useState(0);
  let dated = 0;
  const emotionTotals: EmotionCounts = {};
  for (const row of timeline.daily) {
    dated += row.comments;
    addEmotionCounts(emotionTotals, row.emotions);
  }
  const legend = emotionBreakdown(emotionTotals);
  const undated = Math.max(0, total - dated);
  const rows = unit === 'monthly' ? monthlyCounts(timeline.daily) : timeline[unit];
  const peak = rows.reduce<Count | undefined>((highest, row) => !highest || row.comments >= highest.comments ? row : highest, undefined);
  const max = peak?.comments || 1;
  const lastPage = Math.max(0, Math.ceil(rows.length / pageSize) - 1);
  const activePage = Math.min(page, lastPage);
  const end = rows.length - activePage * pageSize;
  const start = Math.max(0, end - pageSize);
  const displayed = rows.slice(start, end).map(row => {
    const bounds = periodBounds(row.date, unit, range);
    const label = reportPeriod(bounds);
    return { ...row, bounds, label, breakdown: emotionBreakdown(row.emotions),
      isApplied: bounds.date_from === range.date_from && bounds.date_to === range.date_to };
  });

  return <section className={`${dashboard.chart} ${styles.activity}`} data-color="blue" aria-labelledby="comment-activity-heading">
    <div className={styles.activityHeader}>
      <div><h2 id="comment-activity-heading">Actividad de los comentarios por fecha</h2>
        <p>Conteo con los filtros aplicados, por fecha del comentario en hora de Colombia.</p></div>
      {rows.length > 0 && <label>Agrupar<select value={unit} onChange={event => { setUnit(event.target.value as Unit); setPage(0); }}>
        <option value="daily">Por día</option><option value="weekly">Por semana</option><option value="monthly">Por mes</option>
      </select></label>}
    </div>

    <dl className={styles.activityMetrics}>
      <div><dt>Total de comentarios del filtro</dt><dd><strong>{metric(total)}</strong></dd></div>
      <div><dt>Comentarios con fecha</dt><dd><strong>{metric(dated)}</strong></dd></div>
      {peak && <div><dt>Período de mayor actividad</dt><dd><strong>{metric(peak.comments)}</strong> <span>{reportPeriod(periodBounds(peak.date, unit, range))}</span></dd></div>}
      {undated > 0 && <div><dt>Comentarios sin fecha</dt><dd><strong>{metric(undated)}</strong> <span>Incluidos en el listado</span></dd></div>}
    </dl>

    {!rows.length ? <p className={dashboard.empty}>No hay comentarios con fecha para esta selección.</p> : <>
      <p id="comment-activity-caption">El gráfico muestra {unit === 'weekly' ? 'semanas de lunes a domingo' : unit === 'daily' ? 'días' : 'meses'} con comentarios capturados. Selecciona una barra para aplicar su rango de fechas.</p>
      {legend.length > 0 && <ul className={styles.emotionLegend} aria-label="Emociones en los comentarios con fecha">
        {legend.map(({ name, count }) => <li key={name}><EmotionBadge name={name} count={count} /></li>)}
      </ul>}
      {(emotionTotals['No determinada'] || emotionTotals['Sin análisis emocional']) ? <p>
        {emotionTotals['No determinada'] ? '«No determinada» indica que el análisis no identificó una emoción. ' : ''}
        {emotionTotals['Sin análisis emocional'] ? '«Sin análisis emocional» incluye comentarios pendientes e interacciones de solo emojis o signos.' : ''}
      </p> : null}
      <div className={dashboard.chartScroll} role="region" aria-label="Gráfico de comentarios por fecha" aria-describedby="comment-activity-caption" tabIndex={0}>
        <ul className={`${dashboard.weeklyBars} ${styles.activityBars}`}>
          {displayed.map(({ date, comments, bounds, label, isApplied, breakdown }) => {
            const stamp = new Date(`${unit === 'monthly' ? date : bounds.date_from}T00:00:00Z`);
            const countText = `${metric(comments)} ${comments === 1 ? 'comentario' : 'comentarios'}`;
            const detail = breakdown.map(({ name, count }) => `${name}: ${metric(count)}`).join(', ');
            const barLabel = `${label}, ${countText}${detail ? ` · ${detail}` : ''}`;
            return <li key={date}>
              <button type="button" className={dashboard.weekBar} disabled={isApplied} aria-label={`${isApplied ? 'Período aplicado' : 'Filtrar'} ${barLabel}`} title={barLabel} onClick={() => onPeriodChange(bounds)}>
                <strong>{metric(comments)}</strong>
                <span className={dashboard.columnTrack} aria-hidden="true">
                  <span className={breakdown.length ? styles.emotionStack : undefined} style={{ height: `${comments / max * 100}%` }}>
                    {breakdown.map(({ name, count }) => <span key={name} style={{ backgroundColor: emotionColors[name], flex: count }} />)}
                  </span>
                </span>
                <span>{unit === 'monthly' ? monthLabel.format(stamp) : dayLabel.format(stamp)}</span>
              </button>
            </li>;
          })}
        </ul>
      </div>

      <div className={dashboard.weekFooter}>
        <a className={dashboard.chartLink} href="#opinion-results">Ir a los comentarios <ArrowDown size={14} aria-hidden="true" /></a>
        {lastPage > 0 && <div className={dashboard.weekNavigation} role="group" aria-label="Navegar períodos del gráfico">
          <button type="button" className="btn-secondary" aria-label="Períodos anteriores" disabled={activePage === lastPage} onClick={() => setPage(activePage + 1)}><ChevronLeft size={16} aria-hidden="true" /></button>
          <span role="status">Períodos {start + 1} a {end} de {rows.length}</span>
          <button type="button" className="btn-secondary" aria-label="Períodos más recientes" disabled={activePage === 0} onClick={() => setPage(activePage - 1)}><ChevronRight size={16} aria-hidden="true" /></button>
        </div>}
      </div>

      <details className={styles.activityDetail}>
        <summary>Ver conteo exacto por fecha</summary>
        <table aria-label="Conteo de los períodos visibles en el gráfico">
          <thead><tr><th scope="col">Fecha o rango</th><th scope="col">Comentarios</th><th scope="col">Del total con fecha</th></tr></thead>
          <tbody>{displayed.map(row => <Fragment key={row.date}>
            <tr className={row.breakdown.length ? styles.dateWithBreakdown : undefined}>
              <th scope="row">{row.label}</th><td>{metric(row.comments)}</td><td>{percentage.format(row.comments / dated)}</td>
            </tr>
            {row.breakdown.length > 0 && <tr className={styles.emotionDetail}><td colSpan={3}>
              <ul className={styles.emotionLegend} aria-label={`Conteo por emoción · ${row.label}`}>
                {row.breakdown.map(({ name, count }) => <li key={name}><EmotionBadge name={name} count={count} /></li>)}
              </ul>
            </td></tr>}
          </Fragment>)}</tbody>
        </table>
      </details>
    </>}
  </section>;
}
