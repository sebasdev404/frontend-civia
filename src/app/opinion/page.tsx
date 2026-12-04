"use client";
import {useHydrated} from '@/hooks/useHydrated';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, CalendarDays, RefreshCw, Search, Sparkles, Video, X } from 'lucide-react';
import { API, type ConversationOverview, type PublicationContext, type MetaSyncJob } from '@/lib/api/client';
import styles from './opinion.module.scss';
import dashboard from '@/components/analytics/AnalyticsDashboard.module.scss';
import OpinionOverview from './OpinionOverview';
import AnalysisDateControls, {AnalysisDateMode} from '@/components/analytics/AnalysisDateControls';
import TemporalDetail from '@/components/analytics/TemporalDetail';
import ReactionOpinion from '@/components/analytics/ReactionOpinion';
import { LoadingNotice } from '@/components/ui/LoadingNotice';
import { useOpinionOptions } from '@/hooks/useOpinionOptions';
import {DateRange,EMPTY_RANGE,monthRange} from '@/lib/periods';
import { metric } from '@/lib/analytics';
import { reportPeriod } from '@/lib/analytics-report';
import { type OpinionScope, opinionApiParams, opinionCommentsHref, opinionContextLabels, opinionHref, readOpinionScope } from '@/lib/opinion-navigation';

const emptyContext: PublicationContext = { title: '', caption: '', summary: '', transcript: '', ready: false, is_video: false, source: 'missing' };

function analysisStatus(data: ConversationOverview) {
  if (!data.ai_available) return 'La IA no está disponible.';
  if (!data.automatic_analysis) return 'Puedes iniciar el análisis completo con el botón.';
  if (data.analysis_status === 'running' || data.analysis_status === 'queued') return 'Análisis automático en curso.';
  if (['failed', 'partial', 'interrupted'].includes(data.analysis_status)) return 'El último lote automático quedó incompleto. Orden para Neiva volverá a intentarlo.';
  return 'Análisis automático activo.';
}

function OpinionContent() {
  const router = useRouter();
  const scope = readOpinionScope(useSearchParams());
  const { month, postId, range } = scope;
  const authReady = useHydrated();
  const [dateMode,setDateMode]=useState<AnalysisDateMode>('range');
  const [data, setData] = useState<ConversationOverview | null>(null);
  const [analysisJob, setAnalysisJob] = useState<MetaSyncJob | null>(null);
  const lastAnalysisRefresh = useRef(0);
  const previousJobStatus = useRef('');
  const [context, setContext] = useState<PublicationContext>(emptyContext);
  const [savedContext, setSavedContext] = useState<PublicationContext>(emptyContext);
  const [loading, setLoading] = useState(true);
  const [contextLoading, setContextLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const requestSequence = useRef(0);
  const contextDirty = Boolean(postId && (context.summary !== savedContext.summary || context.transcript !== savedContext.transcript));
  const hasFilters = Boolean(postId || range.date_from || range.date_to || month !== 'all');
  const automatic = data?.automatic_analysis && data.ai_available;
  const automaticRunning = automatic && (data.analysis_status === 'queued' || data.analysis_status === 'running');
  const isRange = dateMode === 'range';
  const postOptionsRange = isRange ? range : EMPTY_RANGE;
  const postOptionsMonth = isRange ? month : 'all';
  const options = useOpinionOptions(authReady, postOptionsMonth, postOptionsRange);
  const { months, posts } = options;
  const selectedPost = posts.find(post => post.id === postId);
  const postTitle = selectedPost?.title || context.title;

  function updateScope(next: OpinionScope) {
    const href = opinionHref(next);
    if (href !== opinionHref(scope)) router.replace(href, { scroll: false });
  }

  function setPostId(id: string) {
    updateScope({ ...scope, postId: id });
    setNotice('');
  }

  function applyRange(value: DateRange) {
    if (!loading && isRange && month === 'all' && value.date_from === range.date_from && value.date_to === range.date_to) {
      setRevision(current => current + 1);
    }
    setDateMode('range');
    updateScope({ ...scope, range: value, month: 'all' });
  }

  function clearFilters() {
    updateScope({ postId: '', month: 'all', range: EMPTY_RANGE });
    setNotice('');
  }

  useEffect(() => {
    if (!authReady) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const job = await API.conversation.getAnalysisJob(controller.signal);
        if (controller.signal.aborted) return;
        setAnalysisJob(job);
        const active = ['queued', 'running', 'cancelling'].includes(job.status);
        const identity = `${job.id}:${job.status}`;
        if ((active && Date.now() - lastAnalysisRefresh.current > 15000) ||
            (previousJobStatus.current && previousJobStatus.current !== identity && !active)) {
          lastAnalysisRefresh.current = Date.now(); setRevision(value => value + 1);
        }
        previousJobStatus.current = identity;
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'No se pudo consultar el avance del análisis.');
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 3000);
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [authReady]);

  useEffect(() => {
    if (!automatic || busy) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') setRevision(value => value + 1);
    }, 30_000);
    return () => clearInterval(timer);
  }, [automatic, busy]);

  const { date_from, date_to } = range;
  const params = useCallback(() => opinionApiParams({ month, postId, range: { date_from, date_to } }), [month, postId, date_from, date_to]);

  useEffect(() => {
    if (!authReady) return;
    const controller = new AbortController();
    const sequence = ++requestSequence.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- The effect owns this asynchronous request and its loading lifecycle.
    setLoading(true);
    API.conversation.getOverview(params(), controller.signal).then(result => {
      if (!controller.signal.aborted && sequence === requestSequence.current) {
        setData(result); setError('');
      }
    }).catch(e => { if (!controller.signal.aborted && sequence === requestSequence.current) { setError(e.message); setData(null); } })
      .finally(() => { if (!controller.signal.aborted && sequence === requestSequence.current) setLoading(false); });
    return () => controller.abort();
  }, [authReady, params, revision]);

  useEffect(() => {
    if (!authReady) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Reset transient controls when the external route, permission or capture scope changes.
    setContext(emptyContext);
    if (!postId) { setContextLoading(false); return; }
    const controller = new AbortController();
    setContextLoading(true);
    API.conversation.getContext(postId, controller.signal).then(value => { setContext(value); setSavedContext(value); })
      .catch(e => { if (e.name !== 'AbortError') setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setContextLoading(false); });
    return () => controller.abort();
  }, [authReady, postId]);

  async function saveContext() {
    setBusy(true); setError(''); setNotice('');
    try {
      const saved = await API.conversation.saveContext(postId, { summary: context.summary, transcript: context.transcript });
      setContext(saved); setSavedContext(saved);
      setNotice(automatic
        ? 'Contexto guardado. El análisis automático retomará los comentarios pendientes de esta publicación.'
        : 'Contexto guardado. Pulsa Analizar pendientes y dudosos para actualizar los resultados.');
      setRevision(r => r + 1);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar el contexto.'); }
    finally { setBusy(false); }
  }

  async function analyze(recheckNeutral = false) {
    setBusy(true); setError(''); setNotice('');
    try {
      const job = await API.conversation.startAnalysis({
        month, date_from: range.date_from || undefined, date_to: range.date_to || undefined,
        post_id: postId || undefined, include_review: !recheckNeutral, recheck_neutral: recheckNeutral,
      });
      setAnalysisJob(job);
      setNotice(job.already_running ? 'Ya hay un análisis en curso.' : recheckNeutral
        ? 'Reevaluación iniciada. Busca respaldo o desacuerdo con la publicación en los comentarios clasificados como neutrales.'
        : 'Análisis iniciado. Recorrerá los pendientes y dudosos del período y la publicación seleccionados, aunque salgas de esta pantalla.');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo completar el análisis.'); }
    finally { setBusy(false); }
  }

  const summary = data?.summary;
  const readyToAnalyze = (summary?.pending_eligible ?? summary?.pending ?? 0) + (summary?.uncertain ?? 0);
  const neutralToRecheck = summary?.neutral_recheck_eligible ?? 0;
  const analysisRunning = analysisJob && ['queued', 'running', 'cancelling'].includes(analysisJob.status);
  const analysisUnavailable = busy || loading || contextLoading || contextDirty || !data?.ai_available || automaticRunning || Boolean(analysisRunning);
  const canResume = analysisJob?.id && ['partial', 'failed', 'interrupted', 'cancelled'].includes(analysisJob.status);
  const analysisTotal = Math.max(0, analysisJob?.progress.total ?? 0);
  const analysisCompleted = Math.min(analysisTotal, Math.max(0, analysisJob?.progress.completed ?? 0));
  const analysisPercent = analysisTotal > 0 ? Math.min(100, analysisCompleted / analysisTotal * 100) : analysisJob?.status === 'success' ? 100 : 0;
  const publicationOptions = <>
    <option value="">Todas las publicaciones</option>
    {postId && !selectedPost && <option value={postId}>{postTitle || 'Publicación seleccionada'}</option>}
    {posts.map(post => <option key={post.id} value={post.id}>{post.title}</option>)}
  </>;

  const analysisProgress = analysisJob?.id && <section className={styles.analysisProgress} aria-label="Avance del análisis completo">
        <div className={styles.sectionTitle}><strong>{analysisRunning ? 'Clasificando comentarios con la IA' : 'Último análisis de comentarios'}</strong><span><b>{analysisPercent.toLocaleString('es-CO', {maximumFractionDigits: 1})} %</b> · {analysisCompleted.toLocaleString('es-CO')} de {analysisJob.progress.total != null ? analysisTotal.toLocaleString('es-CO') : '…'} procesados</span></div>
        <p>{analysisJob.progress.filters?.recheck_neutral
          ? 'Esta revisión vuelve a leer los comentarios neutrales del período. Las clasificaciones se actualizan al guardar cada lote.'
          : 'Este análisis procesa los comentarios pendientes y dudosos del período.'}</p>
        <p>{analysisJob.error || analysisJob.progress.detail || analysisJob.result?.detail}</p>
        <p>Alcance del trabajo: {analysisJob.progress.filters?.date_from || analysisJob.progress.filters?.date_to ? `${analysisJob.progress.filters?.date_from || 'Inicio'} → ${analysisJob.progress.filters?.date_to || 'Último dato'}` : analysisJob.progress.filters?.month && analysisJob.progress.filters.month !== 'all' ? analysisJob.progress.filters.month : 'Todos los meses'} · {analysisJob.progress.filters?.post_id ? 'Publicación seleccionada al iniciar' : 'Todas las publicaciones'}.</p>
        {analysisJob.progress.model && <p>Modelo de este trabajo: {analysisJob.progress.model}</p>}
        {analysisTotal > 0 && <><progress max={analysisTotal} value={analysisCompleted} aria-label="Avance de clasificación de comentarios" aria-valuetext={`${analysisPercent.toFixed(1)} % completado`} /><p>{Math.max(0, analysisTotal - analysisCompleted).toLocaleString('es-CO')} comentarios restantes en este trabajo.</p></>}
        <p>{analysisJob.progress.classified ?? 0} clasificados · {analysisJob.progress.uncertain ?? 0} necesitan revisión{analysisJob.progress.failed ? ` · ${analysisJob.progress.failed} pendientes por respuesta incompleta del proveedor` : ''}.</p>
        <div className={styles.actions}>
          {analysisRunning && <button type="button" className="btn-secondary" disabled={busy || analysisJob.status === 'cancelling'} onClick={async () => {setBusy(true);try {setAnalysisJob(await API.conversation.stopAnalysis(analysisJob.id!));} catch (failure) {setError(failure instanceof Error ? failure.message : 'No se pudo solicitar la detención.');} finally {setBusy(false);}}}>{analysisJob.status === 'cancelling' ? 'Deteniendo al terminar el lote…' : 'Detener análisis'}</button>}
          {canResume && <button type="button" className="btn-primary" disabled={busy || !data?.ai_available} onClick={async () => {setBusy(true);setError('');try {setAnalysisJob(await API.conversation.resumeAnalysis(analysisJob.id!));} catch (failure) {setError(failure instanceof Error ? failure.message : 'No se pudo reanudar.');} finally {setBusy(false);}}}>Reanudar análisis guardado</button>}
        </div>
      </section>;

  return (
    <div className={`page ${styles.page}`}>
      <div className={dashboard.board}>
        <header className={dashboard.hero}>
          <div className={dashboard.heroTop}>
            <div><h1>Opinión sobre Johan</h1><p>Comentarios, posturas y temas de Facebook.</p></div>
            {isRange && <div className={dashboard.actions}>
              <button className="btn-secondary" type="button" disabled={busy || loading} onClick={() => setRevision(current => current + 1)}><RefreshCw size={16} aria-hidden="true" /> Actualizar</button>
              <button className="btn-primary" type="button" disabled={analysisUnavailable || !readyToAnalyze} onClick={() => analyze()}><Sparkles size={17} aria-hidden="true" /> {analysisRunning ? 'Análisis en curso…' : 'Analizar pendientes y dudosos'}</button>
              {summary?.neutral_recheck_eligible != null && <button className="btn-secondary" type="button" disabled={analysisUnavailable || !neutralToRecheck} onClick={() => analyze(true)}>
                Reevaluar sin postura ({metric(neutralToRecheck)})
              </button>}
            </div>}
          </div>
          {isRange && <div className={dashboard.heroMeta}>
            <div className={dashboard.period}><CalendarDays size={17} aria-hidden="true" /><span>Período aplicado</span><strong>{reportPeriod(range)}</strong></div>
            <p>Fechas de los comentarios en hora de Colombia{data?.analysis_model && ` · Modelo ${data.analysis_model}`}</p>
          </div>}
        </header>

        {!isRange && <section className={`${styles.filters} ${styles.compareFilters}`} aria-label="Publicación para comparar">
          <label>Publicación<select value={postId} disabled={options.postsLoading} onChange={event => setPostId(event.target.value)}>{publicationOptions}</select></label>
        </section>}
        <AnalysisDateControls compact mode={dateMode} onModeChange={setDateMode} value={range} onChange={applyRange} postId={postId} />

      {error && <div className={styles.error} role="alert">{error}</div>}
      {notice && <div className={styles.notice} role="status">{notice}</div>}
      {(options.postsLoading || (isRange && options.monthsLoading)) && <LoadingNotice label="Cargando opciones de fechas y publicaciones…" variant="inline" />}
      {options.failed && <div className={styles.error} role="alert">No se pudieron cargar todas las opciones de filtro. <button type="button" className="btn-secondary" onClick={options.retry}>Reintentar</button></div>}

      <div className={styles.content} hidden={!isRange}>
      <section className={styles.filters} id="opinion-filters" aria-label="Filtrar opinión sobre Johan">
        <label>Mes<select value={month} disabled={busy || options.monthsLoading} onChange={event => {
          const selectedMonth = event.target.value;
          updateScope({ postId: '', month: selectedMonth, range: monthRange(selectedMonth) });
        }}><option value="all">Todos los meses</option>{month !== 'all' && !months.some(m => m.key === month) && <option value={month}>{month}</option>}{months.filter(m => m.key !== 'all').map(m => <option key={m.key} value={m.key}>{m.label}</option>)}</select></label>
        <label>Publicación<select value={postId} disabled={busy || options.postsLoading} onChange={event => setPostId(event.target.value)}>{publicationOptions}</select></label>
        <Link className={`btn-secondary ${styles.openComments}`} href={opinionCommentsHref(scope)} prefetch={false}><Search size={16} aria-hidden="true" /> Buscar comentarios</Link>
      </section>

      {(postId || hasFilters) && <div className={styles.scope}>
        {postId && <div><strong>Publicación seleccionada</strong>{postTitle && <p>{postTitle}</p>}</div>}
        {hasFilters && <button type="button" className="btn-secondary" disabled={busy} onClick={clearFilters}><X size={16} aria-hidden="true" /> Quitar filtros y ver todo</button>}
      </div>}

      {loading && <LoadingNotice label="Cargando indicadores de opinión del período…" />}
      {data && <OpinionOverview data={data} scope={scope} loading={loading} onPeriodChange={applyRange} />}

      <nav className={dashboard.detailNav} aria-label="Secciones de opinión">
        <Link href={opinionCommentsHref(scope)} prefetch={false}>Comentarios</Link>
        {postId && <a href="#opinion-contexto">Contexto de la publicación</a>}
        <a href="#opinion-actividad">Detalle por fecha</a>
        <a href="#opinion-reacciones">Reacciones</a>
        <a href="#opinion-analysis">Estado del análisis</a>
      </nav>

          {postId && <section id="opinion-contexto" className={`${styles.panel} ${styles.anchor}`}>
            <button type="button" className={styles.backButton} disabled={busy} onClick={() => setPostId('')}><ArrowLeft size={17} aria-hidden="true" /> Volver a todas las publicaciones</button>
            <div className={styles.sectionTitle}><h2><Video size={18} /> Contexto de la publicación</h2>{!contextLoading && <span className={styles.tag}>{opinionContextLabels[context.source]}</span>}</div>
            {contextLoading && <LoadingNotice label="Cargando contexto de la publicación…" variant="inline" />}
            <p>Describe el problema que denuncia Johan, su postura y a quién cuestiona. Para videos, aporta un resumen o la transcripción: Orden para Neiva no reproduce ni escucha el video automáticamente.</p>
            {context.caption && <details className={styles.original}><summary>Ver texto original de la publicación</summary><p>{context.caption}</p></details>}
            <label className={styles.field}>Resumen del contenido<textarea disabled={busy || contextLoading} maxLength={6000} rows={3} value={context.summary} onChange={e => setContext({ ...context, summary: e.target.value })} placeholder="Johan denuncia los robos en Neiva y pide…" /></label>
            <details className={styles.original}><summary>Aportar transcripción del video</summary><label className={styles.field}>Transcripción (hasta 24.000 caracteres)<textarea disabled={busy || contextLoading} rows={6} maxLength={24000} value={context.transcript} onChange={e => setContext({ ...context, transcript: e.target.value })} /></label></details>
            <button className="btn-primary" type="button" disabled={busy || contextLoading || Boolean(analysisRunning) || (!context.summary.trim() && !context.transcript.trim())} onClick={saveContext}>{busy ? 'Procesando…' : 'Guardar resumen y contexto'}</button>
            {contextDirty && <p role="status">Guarda los cambios de contexto antes de analizar.</p>}
          </section>}
      <section id="opinion-actividad" className={styles.anchor} aria-labelledby="opinion-actividad-titulo">
        <h2 id="opinion-actividad-titulo" className={styles.sectionHeading}>Detalle por fecha</h2>
        {!loading && (data?.timeline ? <TemporalDetail key={`${range.date_from}/${range.date_to}`} data={{ ...data.timeline, unknown_dates: data.period?.unknown_dates }} onPeriodChange={applyRange} /> : !error && <p className={dashboard.feedback}>Sin detalle de fechas disponible.</p>)}
      </section>
      <div id="opinion-reacciones" className={styles.anchor}>
        <ReactionOpinion key={`${range.date_from}/${range.date_to}/${postId}`} range={range} postId={postId} />
      </div>
      </div>

      {(isRange || analysisJob?.id) && <section id="opinion-analysis" className={`${styles.panel} ${styles.anchor}`}>
        <h2>Estado del análisis</h2>
        {isRange && data && <p><strong>{analysisStatus(data)}</strong> {metric(readyToAnalyze)} pendientes o dudosos. El análisis recorre el período y la publicación seleccionados.</p>}
        {contextDirty && <p role="status">Guarda el contexto que estás editando antes de analizar.</p>}
        {analysisProgress}
        <details className={styles.original}>
          <summary>Cómo se interpretan las posturas</summary>
          <p>La IA considera las palabras del comentario, su publicación y el mensaje al que responde. Registra por separado postura, emoción, destinatario, tema y argumento.</p>
          <dl className={`${styles.coverageCounts} ${styles.criteria}`}>
            <div><dt><strong>A favor o en contra</strong></dt><dd>El comentario respalda o cuestiona a Johan o su argumento. El enojo ante el problema también puede aparecer en un apoyo.</dd></div>
            <div><dt><strong>Postura mixta</strong></dt><dd>El texto expresa respaldo y crítica genuinos. Un elogio irónico puede ser una crítica.</dd></div>
            <div><dt><strong>Sin postura</strong></dt><dd>El texto se entiende y carece de respaldo o reproche a Johan. Puede ser una pregunta, una solicitud o una crítica a un tercero.</dd></div>
            <div><dt><strong>Postura ambigua</strong></dt><dd>La intención depende de un referente, una respuesta anterior o una ironía que el contexto disponible no permite aclarar.</dd></div>
            <div><dt><strong>Solo emojis o signos</strong></dt><dd>Son interacciones capturadas sin postura asignada. Si hay palabras junto a los emojis, se analiza el comentario completo.</dd></div>
            <div><dt><strong>Pendientes y dudosos</strong></dt><dd>Los pendientes todavía no se han analizado. Los dudosos ya tienen un resultado que requiere revisión.</dd></div>
          </dl>
        </details>
      </section>}
      </div>
    </div>
  );
}

export default function OpinionPage() {
  return <Suspense fallback={<div className="page"><LoadingNotice label="Cargando opinión sobre Johan…" /></div>}><OpinionContent /></Suspense>;
}
