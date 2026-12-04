'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, BarChart3, CalendarDays, Download, FileSpreadsheet, Printer, X } from 'lucide-react';
import { type AnalyticsOverview, metric, snapshotDate } from '@/lib/analytics';
import { type ReportChart, reportCsv, reportGroups, reportOverview } from '@/lib/analytics-report';
import { ComparisonTotal } from '@/components/analytics/ComparisonTotal';
import { APP_NAME, APP_FILE_PREFIX } from '@/lib/brand';
import styles from './ExecutiveReportModal.module.scss';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  data: AnalyticsOverview;
}

function Chart({ chart }: { chart: ReportChart }) {
  const max = Math.max(1, ...chart.rows.map(row => row.value));

  return <section className={styles.chart} data-color={chart.color}>
    <h3>{chart.title}</h3>
    <ComparisonTotal label={chart.totalLabel} value={chart.total} />
    <p>{chart.note}</p>
    {chart.rows.length ? <ul className={styles.bars}>
      {chart.rows.map(row => <li key={row.label}>
        <span>{row.label}</span>
        <div className={styles.track} aria-hidden="true"><div style={{ width: `${(row.value / max) * 100}%` }} /></div>
        <strong>{metric(row.value)}</strong>
      </li>)}
    </ul> : <p className={styles.empty}>Sin datos para el período.</p>}
  </section>;
}

export function ExecutiveReportModal({ isOpen, onClose, data }: Props) {
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const modal = useRef<HTMLDivElement>(null);
  const details = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const prior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    modal.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key !== 'Tab') return;
      const controls = Array.from(modal.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
      const first = controls[0];
      const last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', handleKey);
      prior?.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const overview = reportOverview(data);
  const filename = `${APP_FILE_PREFIX}-indicadores-${new Date(data.generated_at).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })}`;

  function exportCsv() {
    const url = URL.createObjectURL(new Blob([reportCsv(data)], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filename}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function exportPdf() {
    setGenerating(true);
    setError('');
    try {
      const { createAnalyticsReportPdf } = await import('@/lib/analytics-report-pdf');
      createAnalyticsReportPdf(data).save(`${filename}.pdf`);
    } catch {
      setError('No se pudo generar el PDF. Puedes reintentar o imprimir el informe.');
    } finally {
      setGenerating(false);
    }
  }

  return createPortal(<div className={styles.overlay} onClick={onClose}>
    <div ref={modal} role="dialog" aria-modal="true" aria-labelledby="metrics-report-title" className={styles.modal} onClick={event => event.stopPropagation()}>
      <header className={styles.toolbar}>
        <div className={styles.toolbarTitle}><BarChart3 size={19} aria-hidden="true" /><h2 id="metrics-report-title">Informe de indicadores</h2></div>
        <div className={styles.actions}>
          <button type="button" className="btn-secondary" onClick={exportCsv}><FileSpreadsheet size={15} aria-hidden="true" /> Exportar CSV</button>
          <button type="button" className="btn-secondary" onClick={() => window.print()}><Printer size={15} aria-hidden="true" /> Imprimir</button>
          <button type="button" className="btn-primary" disabled={generating} onClick={() => void exportPdf()}><Download size={15} aria-hidden="true" /> {generating ? 'Generando…' : 'Descargar PDF'}</button>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Cerrar informe"><X size={21} aria-hidden="true" /></button>
        </div>
      </header>
      <div className={styles.viewport}>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <article className={styles.report}>
          <header className={styles.hero}>
            <div>
              <p className={styles.brand}>{APP_NAME}</p>
              <h2>Panorama del período</h2>
              <p className={styles.timestamp}>Consulta del {snapshotDate(data.generated_at)} · Hora de Colombia</p>
            </div>
            <div className={styles.period}>
              <CalendarDays size={18} aria-hidden="true" />
              <div><span>Período analizado</span><strong>{overview.period}</strong></div>
            </div>
          </header>

          <dl className={styles.cards}>
            {overview.cards.map(card => <div key={card.label} className={styles.card} data-color={card.color}>
              <dt>{card.label}</dt>
              <dd><strong>{metric(card.value)}</strong><small>{card.note}</small></dd>
            </div>)}
          </dl>

          <section className={styles.overview} aria-labelledby="report-distributions">
            <div className={styles.sectionHeading}>
              <div>
                <h2 id="report-distributions">Distribución de los datos</h2>
                <p className={styles.scaleNote}>Cada gráfico usa como referencia su valor más alto.</p>
              </div>
              <button type="button" className={styles.detailsLink} onClick={() => {
                details.current?.focus({ preventScroll: true });
                details.current?.scrollIntoView({ block: 'start' });
              }}>Ver datos y definiciones <ArrowDown size={15} aria-hidden="true" /></button>
            </div>
            <div className={styles.charts}>{overview.charts.map(chart => <Chart key={chart.title} chart={chart} />)}</div>
          </section>

          <section ref={details} className={styles.details} tabIndex={-1} aria-labelledby="report-details">
            <h2 id="report-details">Datos y definiciones</h2>
            <div className={styles.tables}>
              {reportGroups(data).map(group => <table key={group.title} className={styles.table}>
                <caption>{group.title}</caption>
                <thead><tr><th scope="col">Indicador</th><th scope="col">Valor</th></tr></thead>
                <tbody>{group.rows.map(row => <tr key={row.label}>
                  <th scope="row">{row.label}{row.note && <small>{row.note}</small>}</th>
                  <td>{typeof row.value === 'number' ? metric(row.value) : row.value}</td>
                </tr>)}</tbody>
              </table>)}
            </div>
          </section>
        </article>
      </div>
    </div>
  </div>, document.body);
}
