'use client';

import { useState } from 'react';
import { ArrowDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { metric } from '@/lib/analytics';
import { reportPeriod } from '@/lib/analytics-report';
import { type DateRange, type TemporalBucket, endOfWeek } from '@/lib/periods';
import { ComparisonTotal } from './ComparisonTotal';
import styles from './AnalyticsDashboard.module.scss';

const dayLabel = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' });

interface Props {
  weeks?: TemporalBucket[];
  range: DateRange;
  onPeriodChange: (range: DateRange) => void;
  detailHref: string;
}

export default function WeeklyActivityChart({ weeks: sourceWeeks, range, onPeriodChange, detailHref }: Props) {
  const [page, setPage] = useState(0);
  const weeks = sourceWeeks ?? [];
  const pageSize = 8;
  const lastPage = Math.max(0, Math.ceil(weeks.length / pageSize) - 1);
  const activePage = Math.min(page, lastPage);
  const end = weeks.length - activePage * pageSize;
  const start = Math.max(0, end - pageSize);
  const max = weeks.reduce((highest, week) => Math.max(highest, week.comments), 1);
  const total = sourceWeeks ? weeks.reduce((sum, week) => sum + week.comments, 0) : null;

  return <section className={styles.chart} data-color="blue">
    <h2>Actividad semanal en Facebook</h2>
    <ComparisonTotal label="Total de comentarios con fecha" value={total} />
    <p>Semanas con comentarios capturados. Selecciona una barra para consultar esa semana.</p>
    {!weeks.length ? <p className={styles.empty}>Sin datos para el período.</p> : <>
      <div className={styles.chartScroll} role="region" aria-label="Gráfico de actividad por semana" tabIndex={0}>
        <ul className={styles.weeklyBars}>
          {weeks.slice(start, end).map(({ date, comments }) => {
            const weekEnd = endOfWeek(date);
            const selectedWeek = {
              date_from: range.date_from && range.date_from > date ? range.date_from : date,
              date_to: range.date_to && range.date_to < weekEnd ? range.date_to : weekEnd,
            };
            return <li key={date}>
              <button type="button" className={styles.weekBar} aria-label={`Ver semana del ${reportPeriod({ date_from: date, date_to: date })}, ${metric(comments)} comentarios`} onClick={() => onPeriodChange(selectedWeek)}>
                <strong>{metric(comments)}</strong>
                <span className={styles.columnTrack} aria-hidden="true"><span style={{ height: `${(comments / max) * 100}%` }} /></span>
                <span>{dayLabel.format(new Date(`${date}T00:00:00Z`))}</span>
              </button>
            </li>;
          })}
        </ul>
      </div>
      <div className={styles.weekFooter}>
        <a className={styles.chartLink} href={detailHref}>Ver detalle por fecha <ArrowDown size={14} aria-hidden="true" /></a>
        {lastPage > 0 && <div className={styles.weekNavigation} role="group" aria-label="Navegar semanas del gráfico">
          <button type="button" className="btn-secondary" aria-label="Semanas anteriores" title="Semanas anteriores" disabled={activePage === lastPage} onClick={() => setPage(activePage + 1)}><ChevronLeft size={16} aria-hidden="true" /></button>
          <span role="status">Semanas {start + 1} a {end} de {weeks.length}</span>
          <button type="button" className="btn-secondary" aria-label="Semanas más recientes" title="Semanas más recientes" disabled={activePage === 0} onClick={() => setPage(activePage - 1)}><ChevronRight size={16} aria-hidden="true" /></button>
        </div>}
      </div>
    </>}
  </section>;
}
