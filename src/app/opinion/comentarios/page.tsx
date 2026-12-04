'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, CalendarDays, ExternalLink, FileText, Search, Tag, X } from 'lucide-react';
import dashboard from '@/components/analytics/AnalyticsDashboard.module.scss';
import { CommentAuthor } from '@/components/ui/CommentAuthor';
import { ConversationBadge } from '@/components/ui/ConversationBadge';
import { LoadingNotice } from '@/components/ui/LoadingNotice';
import { Pagination } from '@/components/ui/Pagination';
import PeriodFilter from '@/components/analytics/PeriodFilter';
import { useHydrated } from '@/hooks/useHydrated';
import { useOpinionOptions } from '@/hooks/useOpinionOptions';
import { API, type ConversationComment, type ConversationOverview } from '@/lib/api/client';
import { metric } from '@/lib/analytics';
import { reportPeriod } from '@/lib/analytics-report';
import { EMPTY_RANGE, monthRange } from '@/lib/periods';
import {
  audienceLabels, commentCategories, type CommentCategory, type OpinionCommentFilters, type OpinionScope, opinionApiParams,
  opinionCommentsHref, opinionContextLabels, opinionHref, readCommentFilters, readOpinionScope,
} from '@/lib/opinion-navigation';
import CommentActivity from './CommentActivity';
import styles from './comentarios.module.scss';

type Result = { key: string; data: ConversationOverview; error?: never } | { key: string; data?: never; error: string };
type Activity = { key: string; data: Pick<ConversationOverview, 'timeline' | 'total'> };

function CommentCard({ comment, scope }: { comment: ConversationComment; scope: OpinionScope }) {
  const externalUrl = comment.permalink_url || comment.post_url;
  return <li className={styles.item}>
    <article>
      <div className={styles.commentHeader}>
        <div className={styles.commentAuthor}>
          <CommentAuthor name={comment.author} source="Facebook" />
          {comment.audience === 'page' && <span className={styles.pageAuthor}>Página de Johan</span>}
        </div>
        <span>{comment.time || 'Sin fecha registrada'}</span>
      </div>
      <p className={styles.postTitle}>{comment.post_title}</p>
      {comment.parent && <blockquote><span>En respuesta a</span> {comment.parent}</blockquote>}
      <p className={styles.commentText}>{comment.content}</p>
      <ConversationBadge analysis={comment} />
      <details className={styles.explanation}>
        <summary>Detalle de clasificación</summary>
        <p>{comment.explanation}</p>
        {comment.status === 'analyzed' && <dl>
          <div><dt>Destinatario</dt><dd>{comment.target}</dd></div>
          <div><dt>Tema</dt><dd>{comment.topic}</dd></div>
          {comment.narrative_label && <div><dt>Argumento</dt><dd>{comment.narrative_label}</dd></div>}
          <div><dt>Contexto</dt><dd>{opinionContextLabels[comment.context_source] || 'Publicación'}</dd></div>
          <div><dt>Confianza estimada</dt><dd>{Math.round(comment.confidence * 100)}%</dd></div>
        </dl>}
      </details>
      <div className={styles.commentLinks}>
        <Link href={`${opinionHref({ ...scope, postId: comment.post_id })}#opinion-contexto`} prefetch={false}>Contexto de la publicación <ArrowRight size={14} aria-hidden="true" /></Link>
        {externalUrl && <a href={externalUrl} target="_blank" rel="noopener noreferrer">Ver en Facebook <ExternalLink size={14} aria-hidden="true" /></a>}
      </div>
    </article>
  </li>;
}

function CommentsContent() {
  const query = useSearchParams();
  const ready = useHydrated();
  const scope = readOpinionScope(query);
  const filters = readCommentFilters(query);
  const options = useOpinionOptions(ready, scope.month, scope.range);
  const category = commentCategories[filters.category];
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [activity, setActivity] = useState<Activity | null>(null);
  const pageHeading = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const apiQuery = opinionApiParams(scope, filters).toString();
  const requestKey = `${revision}/${apiQuery}`;
  const activityKey = `${revision}/${opinionCommentsHref(scope, { ...filters, page: 1, size: 5 })}`;
  const activeActivity = activity?.key === activityKey ? activity.data : null;
  const current = result?.key === requestKey ? result : null;
  const data = current?.data;
  const lastPage = Math.max(1, Math.ceil((data?.total ?? 0) / filters.size));
  const invalidPage = Boolean(data && filters.page > lastPage);
  const loading = !current || invalidPage;
  const validPageHref = opinionCommentsHref(scope, { ...filters, page: lastPage });
  const selectedPost = options.posts.find(post => post.id === scope.postId);
  const postTitle = scope.postId ? selectedPost?.title || data?.posts.find(post => post.id === scope.postId)?.title || data?.items[0]?.post_title : '';
  const theme = filters.topic ? data?.themes.find(row => row.topic === filters.topic && row.narrative === filters.narrative) : undefined;
  const themeLabel = theme && theme.topic !== theme.label ? `${theme.topic} · ${theme.label}` : filters.topic || '';

  useEffect(() => {
    pageHeading.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    API.conversation.getOverview(new URLSearchParams(apiQuery), controller.signal)
      .then(value => {
        if (controller.signal.aborted) return;
        setResult({ key: requestKey, data: value });
        setActivity({ key: activityKey, data: { timeline: value.timeline, total: value.total } });
      })
      .catch(error => {
        if (!controller.signal.aborted) setResult({ key: requestKey, error: error instanceof Error ? error.message : 'No se pudieron consultar los comentarios.' });
      });
    return () => controller.abort();
  }, [ready, apiQuery, requestKey, activityKey]);

  useEffect(() => {
    if (invalidPage) window.history.replaceState(null, '', validPageHref);
  }, [invalidPage, validPageHref]);

  function changeFilters(next: OpinionCommentFilters) {
    const currentQuery = new URLSearchParams(window.location.search);
    const currentScope = readOpinionScope(currentQuery);
    const nextScope = next.category === 'undated' ? { ...currentScope, month: 'all', range: EMPTY_RANGE } : currentScope;
    const nextHref = opinionCommentsHref(nextScope, { ...readCommentFilters(currentQuery), page: 1, ...next });
    window.history.replaceState(null, '', nextHref);
  }

  function changeScope(next: Partial<OpinionScope>, keepPrevious = false) {
    const currentQuery = new URLSearchParams(window.location.search);
    const currentScope = readOpinionScope(currentQuery);
    const currentFilters = readCommentFilters(currentQuery);
    const nextScope = { ...currentScope, ...next };
    const datesApplied = Boolean(nextScope.range.date_from || nextScope.range.date_to);
    const category = datesApplied && currentFilters.category === 'undated' ? 'all' : currentFilters.category;
    const nextHref = opinionCommentsHref(nextScope, { ...currentFilters, category, page: 1 });
    if (nextHref === opinionCommentsHref(currentScope, currentFilters)) {
      if (!loading) setRevision(value => value + 1);
      return;
    }
    if (keepPrevious) window.history.pushState(null, '', nextHref);
    else window.history.replaceState(null, '', nextHref);
  }

  function changePage(page: number) {
    if (page === filters.page) return;
    changeFilters({ page });
    resultHeading.current?.focus({ preventScroll: true });
    resultHeading.current?.scrollIntoView({ block: 'start' });
  }

  return <div className="page">
    <section className={`${dashboard.board} ${styles.browser}`} aria-labelledby="opinion-comment-heading">
      <Link className={styles.back} href={opinionHref(scope)}><ArrowLeft size={17} aria-hidden="true" /> Volver a Opinión sobre Johan</Link>
      <header className={dashboard.hero}>
        <div className={dashboard.heroTop}>
          <div>
            <h1 id="opinion-comment-heading" ref={pageHeading} tabIndex={-1}>{filters.topic && filters.category === 'all' ? `Comentarios sobre ${filters.topic}` : category.title}</h1>
            <p>{filters.topic ? 'Comentarios con una clasificación vigente para el tema seleccionado.' : category.description}</p>
          </div>
          {data && !loading && <span className={styles.resultCount} aria-live="polite">{metric(data.total)} {data.total === 1 ? 'comentario' : 'comentarios'}</span>}
        </div>
        <div className={`${dashboard.heroMeta} ${styles.scope}`}>
          <div className={dashboard.period}><CalendarDays size={16} aria-hidden="true" /><span>Período</span><strong>{reportPeriod(scope.range)}</strong></div>
          <div className={dashboard.period}><FileText size={16} aria-hidden="true" /><span>Publicación</span><strong>{scope.postId ? postTitle || 'Publicación seleccionada' : 'Todas las publicaciones de Facebook'}</strong></div>
          {filters.audience !== 'all' && <div className={dashboard.period}><span>Publicado por</span><strong>{audienceLabels[filters.audience]}</strong></div>}
          {themeLabel && <div className={dashboard.period}><Tag size={16} aria-hidden="true" /><span>Tema</span><strong>{themeLabel}</strong></div>}
        </div>
      </header>

      <section className={styles.filters} aria-label="Filtros de comentarios">
        <div className={styles.rangeFilters}>
          <PeriodFilter embedded compact key={`${scope.range.date_from}/${scope.range.date_to}`} value={scope.range}
            onChange={range => changeScope({ month: 'all', range })} />
        </div>
        <label>Mes
          <select name="month" value={scope.month} disabled={options.monthsLoading} onChange={event => changeScope({ month: event.target.value, range: monthRange(event.target.value) })}>
            <option value="all">Todos los meses</option>
            {scope.month !== 'all' && !options.months.some(month => month.key === scope.month) && <option value={scope.month}>{scope.month}</option>}
            {options.months.filter(month => month.key !== 'all').map(month => <option key={month.key} value={month.key}>{month.label}</option>)}
          </select>
        </label>
        <label>Publicación
          <select name="post" value={scope.postId} disabled={options.postsLoading} onChange={event => changeScope({ postId: event.target.value })}>
            <option value="">Todas las publicaciones</option>
            {scope.postId && !selectedPost && <option value={scope.postId}>{postTitle || 'Publicación seleccionada'}</option>}
            {options.posts.map(post => <option key={post.id} value={post.id}>{post.title}</option>)}
          </select>
        </label>
        <label>Categoría
          <select name="category" value={filters.category} onChange={event => changeFilters({ category: event.target.value as CommentCategory })}>
            {Object.entries(commentCategories).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
          </select>
        </label>
        <label>Publicado por
          <select name="audience" value={filters.audience} onChange={event => changeFilters({ audience: event.target.value as OpinionCommentFilters['audience'] })}>
            {Object.entries(audienceLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <form key={filters.search} onSubmit={event => {
          event.preventDefault();
          changeFilters({ search: String(new FormData(event.currentTarget).get('search') || '').trim() });
        }}>
          <label>Buscar dentro de los resultados<input name="search" type="search" defaultValue={filters.search} maxLength={200} placeholder="Texto del comentario o de la publicación" /></label>
          <button type="submit" className="btn-secondary"><Search size={16} aria-hidden="true" /> Buscar</button>
        </form>
        {(options.monthsLoading || options.postsLoading) && <div className={styles.filterFeedback}><LoadingNotice label="Cargando opciones de fechas y publicaciones…" variant="inline" /></div>}
        {options.failed && <div className={styles.filterFeedback} role="alert">Algunas opciones de filtro están temporalmente indisponibles. <button className="btn-secondary" type="button" onClick={options.retry}>Reintentar</button></div>}
        {(filters.search || filters.topic) && <div className={styles.activeFilters}>
          {filters.search && <button type="button" onClick={() => changeFilters({ search: '' })}><X size={14} aria-hidden="true" /> Quitar búsqueda</button>}
          {filters.topic && <button type="button" onClick={() => changeFilters({ topic: '', narrative: '' })}><X size={14} aria-hidden="true" /> Quitar tema</button>}
        </div>}
        <button type="button" className={styles.clearScope} disabled={!scope.postId && scope.month === 'all' && !scope.range.date_from && !scope.range.date_to}
          onClick={() => changeScope({ postId: '', month: 'all', range: EMPTY_RANGE })}>Restablecer fechas y publicación</button>
      </section>

      {activeActivity?.timeline && <CommentActivity key={activityKey} timeline={activeActivity.timeline}
        total={activeActivity.total} range={scope.range} onPeriodChange={range => changeScope({ month: 'all', range }, true)} />}

      <section aria-labelledby="opinion-results">
        <h2 ref={resultHeading} tabIndex={-1} id="opinion-results" className={styles.resultsHeading}>Resultados</h2>
        {loading ? <LoadingNotice label={activeActivity ? 'Cargando comentarios…' : 'Cargando comentarios y actividad por fecha…'} /> : current?.error ? (
          <div className={dashboard.feedback} role="alert"><p>{current.error}</p><button type="button" className="btn-secondary" onClick={() => setRevision(value => value + 1)}>Reintentar</button></div>
        ) : data?.items.length ? <>
          <ul className={styles.list}>{data.items.map(comment => <CommentCard key={`${comment.post_id}:${comment.id}`} comment={comment} scope={scope} />)}</ul>
          <Pagination label="Paginación de comentarios" page={filters.page} pageSize={filters.size} total={data.total} onPageChange={changePage} onPageSizeChange={size => changeFilters({ size })} />
        </> : <p className={dashboard.feedback}>No hay comentarios para esta categoría y estos filtros.</p>}
      </section>
    </section>
  </div>;
}

export default function OpinionCommentsPage() {
  return <Suspense fallback={<div className="page"><LoadingNotice label="Cargando comentarios…" /></div>}><CommentsContent /></Suspense>;
}
