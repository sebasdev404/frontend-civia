'use client';
import { useState } from 'react';
import { RefreshCw, FileText } from 'lucide-react';
import { useAnalyticsOverview } from '@/hooks/useAnalyticsOverview';
import { ExecutiveReportModal } from '@/components/reports/ExecutiveReportModal';
import SentimentChart from '@/components/charts/SentimentChart';
import CategoryChart from '@/components/charts/CategoryChart';
import { CaptureMetrics, CaseMetrics, ContextMetrics, TerritoryRanking, Distribution, SnapshotStatus } from '@/components/analytics/AnalyticsViews';
import styles from '@/components/analytics/AnalyticsViews.module.scss';
import { metric } from '@/lib/analytics';
import AnalysisDateControls, {AnalysisDateMode} from '@/components/analytics/AnalysisDateControls';
import TemporalDetail from '@/components/analytics/TemporalDetail';
import {DateRange,EMPTY_RANGE} from '@/lib/periods';

export default function AnalyticsPage() {
  const [range,setRange]=useState<DateRange>(EMPTY_RANGE);
  const [dateMode,setDateMode]=useState<AnalysisDateMode>('range');
  const { data, loading, error, refresh } = useAnalyticsOverview(range);
  const [reportOpen, setReportOpen] = useState(false);
  return <div className="page">
    <header className={styles.header}><div><h1>Indicadores e informes</h1><p>Cifras del histórico almacenado, con origen, alcance y fecha de consulta. Las clasificaciones históricas están sujetas a revisión.</p></div><div className={styles.actions}>
      <button className="btn-secondary" disabled={loading||dateMode==='compare'} onClick={() => void refresh()}><RefreshCw size={16} />Actualizar cifras</button>
      <button className="btn-primary" disabled={!data || loading || dateMode==='compare'} onClick={() => setReportOpen(true)}><FileText size={16} />Informe de datos</button>
    </div></header>
    <AnalysisDateControls mode={dateMode} onModeChange={setDateMode} value={range} onChange={setRange} basis="Comentarios por fecha de comentario; expedientes por fecha de reporte"/>
    <div hidden={dateMode!=='range'}>
    {loading && <p className={styles.loading} role="status">Consultando indicadores del período…</p>}
    {error && <div className={styles.error} role="alert"><strong>No se pudieron cargar los indicadores</strong><p>{error}</p><button className="btn-secondary" onClick={() => void refresh()}>Reintentar</button></div>}
    {data && <>
      <SnapshotStatus data={data} />
      <p>Los estados de los expedientes corresponden a su estado actual, no a una reconstrucción histórica. Las métricas de publicaciones son acumuladas para las publicaciones del período. {data.cases.unknown_dates||0} expedientes del histórico no tienen fecha interpretable y no se asignan a un rango.</p>
      {data.timeline&&<TemporalDetail key={'timeline-'+range.date_from+range.date_to} title="Comentarios de Facebook por semana y día" data={data.timeline} onPeriodChange={setRange}/>}
      <div className={`${styles.grid} ${styles.chartGrid}`}>
        <section className={styles.panel} data-accent="green">
          <h2>Expedientes por categoría</h2>
          <p>Categorías de los {metric(data.cases.total)} expedientes en bandeja. Se excluyen los duplicados consolidados.</p>
          <CategoryChart values={data.cases.categories} />
        </section>
        <section className={styles.panel} data-accent="yellow">
          <h2>Emociones registradas</h2>
          <p>Etiquetas guardadas en los expedientes. La postura frente a Johan se consulta en Opinión.</p>
          <SentimentChart values={data.cases.emotions} />
        </section>
      </div>
      <h2 className={styles.sectionHeading}>Publicaciones y comentarios</h2><CaptureMetrics data={data} />
      <div className={styles.grid}>
        <section className={styles.panel} data-accent="red">
          <h2>Captura por red social</h2>
          <p>Los comentarios se cuentan por ID dentro de cada publicación. Las barras muestran qué parte de la captura total aporta cada red.</p>
          {data.capture.channels.length ? (
            <ul className={styles.rows}>
              {data.capture.channels.map(row => (
                <li key={row.source}>
                  <span>{row.source}</span>
                  <strong>{metric(row.captured_comments)} capturados</strong>
                  {data.capture.captured_comments > 0 && (
                    <progress aria-hidden="true" max={data.capture.captured_comments} value={row.captured_comments} />
                  )}
                  <small>{metric(row.posts)} publicaciones · {metric(row.reported_comments)} comentarios reportados guardados</small>
                </li>
              ))}
            </ul>
          ) : <p>No hay publicaciones guardadas por red social.</p>}
        </section>
        <ContextMetrics data={data} />
      </div>
      <h2 className={styles.sectionHeading}>Expedientes y clasificación guardada</h2><CaseMetrics data={data} />
      <div className={styles.grid}>
        <section className={styles.panel}><h2>Estados registrados</h2><Distribution values={data.cases.statuses} /></section>
        <section className={styles.panel}><h2>Dependencia registrada</h2><p>Incluye asignaciones históricas sujetas a verificación; no demuestra actuaciones realizadas.</p><Distribution values={data.cases.departments} /></section>
      </div>
      <div className={styles.grid}>
        <TerritoryRanking data={data} />
        <section className={styles.panel}><h2>Palabras frecuentes en la captura</h2><p>Frecuencia textual de palabras en los comentarios capturados. No se traduce automáticamente en gravedad o solicitudes de atención.</p><div className={styles.terms}>{data.capture.top_terms.map(row => <span key={row.term}>{row.term} · {metric(row.count)}</span>)}</div>{!data.capture.top_terms.length && <p>Sin texto disponible para calcular frecuencias.</p>}</section>
        <section className={styles.panel}><h2>Tiempo promedio de atención</h2><p><strong>{data.response_time.average_hours == null ? 'No disponible' : `${data.response_time.average_hours} horas`}</strong></p><p>{data.response_time.reason}</p></section>
      </div>
    </>}
    </div>
    {reportOpen && data && dateMode==='range' && <ExecutiveReportModal isOpen onClose={() => setReportOpen(false)} data={data} />}
  </div>;
}
