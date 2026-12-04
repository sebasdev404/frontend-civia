'use client';

import { useState } from 'react';
import { CalendarDays, FileText, FolderOpen, MapPin, MessagesSquare, RefreshCw, TriangleAlert } from 'lucide-react';
import { ExecutiveReportModal } from '@/components/reports/ExecutiveReportModal';
import { LoadingNotice } from '@/components/ui/LoadingNotice';
import AnalysisDateControls, { type AnalysisDateMode } from '@/components/analytics/AnalysisDateControls';
import { ComparisonTotal } from '@/components/analytics/ComparisonTotal';
import { CaptureMetrics, CaseMetrics, ContextMetrics, Distribution, TerritoryRanking } from '@/components/analytics/AnalyticsViews';
import TemporalDetail from '@/components/analytics/TemporalDetail';
import WeeklyActivityChart from '@/components/analytics/WeeklyActivityChart';
import CategoryChart from '@/components/charts/CategoryChart';
import SentimentChart from '@/components/charts/SentimentChart';
import { useAnalyticsOverview } from '@/hooks/useAnalyticsOverview';
import { type AnalyticsOverview, metric, snapshotDate } from '@/lib/analytics';
import { type ReportChart, reportOverview, reportPeriod } from '@/lib/analytics-report';
import { type DateRange, EMPTY_RANGE } from '@/lib/periods';
import styles from '@/components/analytics/AnalyticsDashboard.module.scss';

const cardIcons = { blue: FolderOpen, amber: TriangleAlert, teal: MessagesSquare, violet: MapPin };

function OverviewChart({ chart }: { chart: ReportChart }) {
  const max = Math.max(1, ...chart.rows.map(row => row.value));
  return <section className={styles.chart} data-color={chart.color}>
    <h2>{chart.title}</h2>
    <ComparisonTotal label={chart.totalLabel} value={chart.total} />
    <p>{chart.note}</p>
    {chart.rows.length ? (
      <ul className={styles.rankedBars}>
        {chart.rows.map(row => <li key={row.label}>
          <span>{row.label}</span><strong>{metric(row.value)}</strong>
          <span className={styles.barTrack} aria-hidden="true"><span style={{ width: `${(row.value / max) * 100}%` }} /></span>
        </li>)}
      </ul>
    ) : <p className={styles.empty}>Sin datos para el período.</p>}
  </section>;
}

function IndicatorDetails({ data, range, onPeriodChange }: { data: AnalyticsOverview; range: DateRange; onPeriodChange: (range: DateRange) => void }) {
  return <div className={styles.detailSections}>
    <section id="indicadores-actividad" className={styles.detailSection} aria-labelledby="indicadores-actividad-titulo">
      <h2 id="indicadores-actividad-titulo">Actividad por fecha</h2>
      {data.timeline ? <TemporalDetail key={`${range.date_from}/${range.date_to}`} title="Comentarios de Facebook por semana y día" data={data.timeline} onPeriodChange={onPeriodChange} /> : <p className={styles.empty}>Sin detalle de fechas disponible.</p>}
    </section>

    <section id="indicadores-expedientes" className={styles.detailSection} aria-labelledby="indicadores-expedientes-titulo">
      <h2 id="indicadores-expedientes-titulo">Expedientes</h2>
      <CaseMetrics data={data} />
      <div className={styles.detailGrid}>
        <section className={styles.chart}>
          <h3>Expedientes por categoría</h3>
          <p>Clasificación de los {metric(data.cases.total)} expedientes en bandeja.</p>
          <CategoryChart values={data.cases.categories} />
        </section>
        <section className={styles.chart}>
          <h3>Emociones registradas</h3>
          <p>Etiquetas del expediente. Las posturas frente a Johan se consultan en Opinión.</p>
          <SentimentChart values={data.cases.emotions} />
        </section>
        <section className={styles.chart}>
          <h3>Dependencia registrada</h3>
          <p>Asignaciones históricas sujetas a verificación.</p>
          <Distribution values={data.cases.departments} totalLabel="Total de expedientes en la distribución" />
        </section>
        <section className={styles.chart}>
          <h3>Tiempo promedio de atención</h3>
          <p className={styles.measurement}>{data.response_time.average_hours == null ? 'No disponible' : `${metric(data.response_time.average_hours)} horas`}</p>
          <p>{data.response_time.reason}</p>
        </section>
      </div>
    </section>

    <section id="indicadores-redes" className={styles.detailSection} aria-labelledby="indicadores-redes-titulo">
      <h2 id="indicadores-redes-titulo">Redes y conversación</h2>
      <CaptureMetrics data={data} />
      <section className={styles.chart}>
        <h3>Cobertura por red</h3>
        <p>Los comentarios capturados y los conteos reportados por Meta tienen bases de medición distintas.</p>
        <div className={styles.comparisonTotals}>
          <ComparisonTotal label="Total de publicaciones" value={data.capture.posts} />
          <ComparisonTotal label="Total de comentarios capturados" value={data.capture.captured_comments} />
          <ComparisonTotal label="Total reportado disponible en Meta" value={data.capture.reported_comments} />
        </div>
        {data.capture.channels.length ? (
          <div className={styles.chartScroll} role="region" aria-label="Tabla de cobertura por red" tabIndex={0}>
            <table className={styles.coverage}>
              <thead><tr><th scope="col">Red</th><th scope="col">Publicaciones</th><th scope="col">Comentarios capturados</th><th scope="col">Comentarios reportados por Meta</th></tr></thead>
              <tbody>{data.capture.channels.map(row => <tr key={row.source}>
                <th scope="row">{row.source}</th><td>{metric(row.posts)}</td><td>{metric(row.captured_comments)}</td><td>{metric(row.reported_comments)}</td>
              </tr>)}</tbody>
            </table>
          </div>
        ) : <p className={styles.empty}>Sin publicaciones guardadas por red social.</p>}
      </section>
      <div className={styles.detailGrid}>
        <ContextMetrics data={data} />
        <section className={styles.chart}>
          <h3>Palabras frecuentes en la captura</h3>
          <ComparisonTotal label="Total de comentarios capturados" value={data.capture.captured_comments} />
          <p>Frecuencia textual en los comentarios capturados.</p>
          {data.capture.top_terms.length ? <ul className={styles.terms}>
            {data.capture.top_terms.map(row => <li key={row.term}>{row.term} <strong>{metric(row.count)}</strong></li>)}
          </ul> : <p className={styles.empty}>Sin texto disponible para calcular frecuencias.</p>}
        </section>
      </div>
    </section>

    <section id="indicadores-territorio" className={styles.detailSection} aria-labelledby="indicadores-territorio-titulo">
      <h2 id="indicadores-territorio-titulo">Territorio</h2>
      <TerritoryRanking data={data} />
    </section>

    <details className={styles.methodology}>
      <summary>Alcance y criterios de medición</summary>
      <p>{data.scope}</p>
      <ul>
        <li>Los filtros usan la fecha del comentario y la fecha de reporte del expediente. Se incluyen ambos extremos del rango en hora de Colombia.</li>
        <li>Los estados reflejan la situación actual de los expedientes del período.</li>
        <li>Los conteos de publicaciones son acumulados para las publicaciones del período.</li>
        {data.cases.unknown_dates != null && <li>{metric(data.cases.unknown_dates)} expedientes del histórico carecen de fecha interpretable y quedan fuera de los rangos con fechas.</li>}
      </ul>
    </details>
  </div>;
}

export default function AnalyticsPage() {
  const [range, setRange] = useState<DateRange>(EMPTY_RANGE);
  const [dateMode, setDateMode] = useState<AnalysisDateMode>('range');
  const [reportOpen, setReportOpen] = useState(false);
  const { data, loading, error, refresh } = useAnalyticsOverview(range);
  const isRange = dateMode === 'range';
  const isHistory = !range.date_from && !range.date_to;
  const overview = data && !loading && !error ? reportOverview(data) : null;

  function applyRange(next: DateRange) {
    if (next.date_from === range.date_from && next.date_to === range.date_to) {
      if (!loading) void refresh();
      return;
    }
    setRange(next);
  }

  return <div className="page">
    <div className={styles.board}>
      <header className={styles.hero}>
        <div className={styles.heroTop}>
          <div><h1>Indicadores e informes</h1><p>Expedientes, conversación ciudadana y actividad territorial.</p></div>
          <div className={styles.actions}>
            <button type="button" className="btn-secondary" disabled={loading || !isRange} onClick={() => void refresh()}><RefreshCw size={16} aria-hidden="true" /> Actualizar cifras</button>
            <button type="button" className="btn-primary" disabled={!overview || !isRange} onClick={() => setReportOpen(true)}><FileText size={16} aria-hidden="true" /> Informe de datos</button>
          </div>
        </div>
        {isRange && <div className={styles.heroMeta}>
          <div className={styles.period}><CalendarDays size={17} aria-hidden="true" /><span>Período aplicado</span><strong>{overview?.period ?? reportPeriod(range)}</strong></div>
          {overview && data && <p>Consulta del {snapshotDate(data.generated_at)}<span> · </span>Última modificación {snapshotDate(data.data_updated_at)}</p>}
        </div>}
      </header>

      <AnalysisDateControls compact mode={dateMode} onModeChange={setDateMode} value={range} onChange={applyRange} />

      {isRange && loading && <LoadingNotice label={isHistory ? 'Consultando todo el histórico…' : 'Consultando indicadores del período…'} />}
      {isRange && error && <div className={styles.feedback} role="alert"><strong>No se pudieron cargar los indicadores.</strong><p>{error}</p><button type="button" className="btn-secondary" onClick={() => void refresh()}>Reintentar</button></div>}

      {isRange && overview && data && <>
        <dl className={styles.kpis} aria-label="Cifras principales del período">
          {overview.cards.map(card => {
            const Icon = cardIcons[card.color];
            return <div key={card.label} className={styles.kpi} data-color={card.color}>
              <dt><Icon size={17} aria-hidden="true" />{card.label}</dt>
              <dd><strong>{metric(card.value)}</strong><small>{card.note}</small></dd>
            </div>;
          })}
        </dl>
        <div className={styles.chartGrid}>
          <WeeklyActivityChart weeks={data.timeline?.weekly} range={range} onPeriodChange={applyRange} detailHref="#indicadores-actividad" />
          {overview.charts.filter(chart => chart.id !== 'activity').map(chart => <OverviewChart key={chart.id} chart={chart} />)}
        </div>

        <nav className={styles.detailNav} aria-label="Secciones de indicadores">
          <a href="#indicadores-actividad">Actividad por fecha</a>
          <a href="#indicadores-expedientes">Expedientes</a>
          <a href="#indicadores-redes">Redes y conversación</a>
          <a href="#indicadores-territorio">Territorio</a>
        </nav>
        <IndicatorDetails data={data} range={range} onPeriodChange={applyRange} />
      </>}

      {reportOpen && isRange && overview && data && <ExecutiveReportModal isOpen onClose={() => setReportOpen(false)} data={data} />}
    </div>
  </div>;
}
