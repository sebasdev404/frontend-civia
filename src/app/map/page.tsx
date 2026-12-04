"use client";

import { useState, useMemo, useEffect } from 'react';
import { LoadingNotice } from '@/components/ui/LoadingNotice';
import Link from 'next/link';
import styles from './map.module.scss';
import ThermometerMap from '@/components/map/ThermometerMap';
import { mapPriorities, type MapIncident, type MapPriority, type TerritorialReport } from '@/components/map/types';
import { Layers, Search, TrendingUp, ArrowUpRight, RotateCcw, X, ChevronDown } from 'lucide-react';
import { API } from '@/lib/api/client';
import { metric } from '@/lib/analytics';
import PeriodFilter from '@/components/analytics/PeriodFilter';
import TemporalDetail from '@/components/analytics/TemporalDetail';
import {DateRange,EMPTY_RANGE,periodParams} from '@/lib/periods';
import periodStyles from '@/components/analytics/PeriodAnalysis.module.scss';
import { EMPTY_MAP_FILTERS, mapFilterResults, mapTimeline, type MapFilterField } from './map-filters';

type MapSnapshot = { scope: string; page: number; data: TerritorialReport };
const PRIORITIES = Object.keys(mapPriorities) as MapPriority[];
const PAGE_SIZE = 30;

const zoneLabels: Record<string, string> = {
  'comuna-1': 'Comuna 1 · Norte / Cándido Leguízamo',
  'comuna-2': 'Comuna 2 · Nororiente / Las Granjas',
  'comuna-3': 'Comuna 3 · Quirinal / Campo Núñez',
  'comuna-4': 'Comuna 4 · Centro Histórico / Malecón',
  'comuna-5': 'Comuna 5 · Oriente / Buganviles',
  'comuna-6': 'Comuna 6 · Sur / Canaima - Timanco',
  'comuna-7': 'Comuna 7 · Suroriente / Ipanema',
  'comuna-8': 'Comuna 8 · Suroriente / Las Américas',
  'comuna-9': 'Comuna 9 · Norte Alto / Galindo',
  'comuna-10': 'Comuna 10 · Oriente Alto / Las Catleyas',
  caguan: 'Corregimiento El Caguán',
};

const ZONE_COORDINATES: Record<string, { center: [number, number]; zoom: number }> = {
  all: { center: [2.9273, -75.2819], zoom: 13 },
  'comuna-1': { center: [2.9480, -75.2950], zoom: 14 },
  'comuna-2': { center: [2.9420, -75.2850], zoom: 14 },
  'comuna-3': { center: [2.9340, -75.2820], zoom: 14 },
  'comuna-4': { center: [2.9290, -75.2890], zoom: 14 },
  'comuna-5': { center: [2.9320, -75.2720], zoom: 14 },
  'comuna-6': { center: [2.9050, -75.2850], zoom: 14 },
  'comuna-7': { center: [2.9180, -75.2680], zoom: 14 },
  'comuna-8': { center: [2.9230, -75.2600], zoom: 14 },
  'comuna-9': { center: [2.9600, -75.2920], zoom: 14 },
  'comuna-10': { center: [2.9380, -75.2620], zoom: 14 },
  'caguan': { center: [2.8600, -75.2750], zoom: 14 },
};

export default function MapPage() {
  const [range,setRange]=useState<DateRange>(EMPTY_RANGE);
  const [unlocatedPage,setUnlocatedPage]=useState(0);
  const [snapshot,setSnapshot]=useState<MapSnapshot|null>(null);
  const [failure,setFailure]=useState<{scope:string;page:number}|null>(null);
  const [revision,setRevision]=useState(0);
  const [search, setSearch] = useState('');
  const [mapSearch,setMapSearch]=useState('');
  useEffect(()=>{
    const normalized = search.trim();
    if (normalized === mapSearch) return;
    const timer=setTimeout(()=>{setMapSearch(normalized);setUnlocatedPage(0);},300);
    return()=>clearTimeout(timer);
  },[search,mapSearch]);
  const [filters, setFilters] = useState(EMPTY_MAP_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { date_from, date_to } = range;
  const scope = JSON.stringify([date_from, date_to, mapSearch, revision]);
  const changingSearch = search.trim() !== mapSearch;
  const reportData = !changingSearch && snapshot?.scope === scope ? snapshot.data : null;
  const mapError = !changingSearch && failure?.scope === scope && failure.page === unlocatedPage;
  const mapLoading = !reportData && !mapError;
  const unlocatedLoading = Boolean(reportData && snapshot?.page !== unlocatedPage && !mapError);

  useEffect(() => {
    const controller = new AbortController();
    const params = periodParams({date_from,date_to});
    params.set('unlocated_offset', String(unlocatedPage*PAGE_SIZE));
    if (mapSearch) params.set('search', mapSearch);
    API.map.getReports(params, controller.signal).then(data => {
      if (!controller.signal.aborted) {
        setSnapshot({ scope, page: unlocatedPage, data });
        setFailure(null);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setFailure({ scope, page: unlocatedPage });
    });
    return () => controller.abort();
  }, [date_from,date_to,unlocatedPage,mapSearch,scope]);

  const incidents = useMemo<MapIncident[]>(() => (reportData?.items ?? []).map(item => ({
    ...item,
    priority: item.priority && Object.hasOwn(mapPriorities, item.priority) ? item.priority as MapPriority : 'Sin determinar',
    status: item.status || 'Sin estado registrado',
    category: item.category || 'Sin clasificar',
    source: item.source || 'Sin fuente registrada',
    reportsCount: item.reports_count ?? 1,
    dateTime: item.date_time || 'Sin fecha confirmada',
  })), [reportData]);
  const { visible: filteredIncidents, facets } = useMemo(() => mapFilterResults(incidents, filters), [incidents, filters]);
  const filteredTimeline = useMemo(() => mapTimeline(filteredIncidents), [filteredIncidents]);
  const selectedIncident = filteredIncidents.find(point => point.id === selectedId) ?? null;
  const topBarrios = [...facets.neighborhood].filter(([, count]) => count > 0).sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0], 'es-CO')).slice(0, 5);
  const allPriorities = [...facets.priority.values()].reduce((total, count) => total + count, 0);

  function changeFilter(field: MapFilterField, value: string) {
    setFilters(current => ({ ...current, ...(field === 'zone' ? { neighborhood: 'all' } : {}), [field]: value }));
    setSelectedId(null);
  }

  function changeRange(value: DateRange) {
    setRange(value);
    setUnlocatedPage(0);
    setSelectedId(null);
    if (value.date_from === date_from && value.date_to === date_to) setRevision(current => current + 1);
  }

  const handleResetFilters = () => {
    setSearch('');
    setMapSearch('');
    setFilters(EMPTY_MAP_FILTERS);
    setRange(EMPTY_RANGE);
    setUnlocatedPage(0);
    setSelectedId(null);
  };

  const focusedNeighborhood = filters.neighborhood === 'all' ? null : incidents.find(point => point.neighborhood === filters.neighborhood);
  const currentZoneSettings = focusedNeighborhood
    ? { center: [focusedNeighborhood.lat, focusedNeighborhood.lng] as [number, number], zoom: 15 }
    : ZONE_COORDINATES[filters.zone] || ZONE_COORDINATES.all;

  function filterSelect(field: MapFilterField, label: string, allLabel: string, labels: Record<string,string> = {}) {
    const counts = facets[field];
    const options = new Set([...counts.keys(), ...(filters[field] === 'all' ? [] : [filters[field]])]);
    const all = [...counts.values()].reduce((sum,count) => sum + count, 0);
    return <div className={styles['filter-group']}>
      <label htmlFor={`map-${field}`}>{label}</label>
      <select id={`map-${field}`} className={styles['filter-select']} value={filters[field]} onChange={event=>changeFilter(field,event.target.value)}>
        <option value="all">{allLabel}{reportData ? ` (${metric(all)})` : ''}</option>
        {[...options].sort((a,b)=>a.localeCompare(b,'es-CO',{numeric:true})).map(value=><option key={value} value={value}>
          {Object.hasOwn(labels,value) ? labels[value] : value}{reportData ? ` (${metric(counts.get(value) ?? 0)})` : ''}
        </option>)}
      </select>
    </div>;
  }

  return (
    <div className="page">
      <div className="page-header">
        <h1>Mapa de reportes</h1>
        <p>Explora menciones territoriales de comentarios capturados. Selecciona una zona para consultar su evidencia.</p>
      </div>

      <details className={styles['context-note']}><summary>Ubicaciones aproximadas, no reportes confirmados<ChevronDown size={17} /></summary><p>Se revisan todos los comentarios capturados, tengan o no un expediente. Solo se dibujan referencias a lugares presentes en el texto original. Los puntos representan referencias de barrio o comuna, no direcciones exactas ni GPS del ciudadano. Una mención no confirma un problema. Los comentarios sin lugar reconocible quedan en la bandeja inferior para revisión; no se inventan coordenadas.</p></details>
      {mapError && <div role="alert" className={styles['map-feedback']}>
        {reportData ? 'No se pudo cargar esta página de comentarios sin ubicación.' : 'No se pudieron consultar las menciones del mapa.'}
        <button type="button" className="btn-secondary" onClick={()=>setRevision(current=>current+1)}>Reintentar</button>
      </div>}

      <PeriodFilter key={`range-${date_from}/${date_to}`} value={range} onChange={changeRange}/>
      {mapLoading&&<LoadingNotice label="Cargando comentarios y referencias territoriales del período…" />}
      {reportData&&<section className={periodStyles.panel}><h2>Cobertura del período y la búsqueda</h2>
        <p><strong>{metric(reportData.summary.located_comments + reportData.summary.unlocated_comments)} comentarios encontrados</strong> · {metric(reportData.summary.located_comments)} con lugar reconocible · {metric(reportData.summary.unlocated_comments)} sin ubicación reconocible.</p>
        <p>{metric(reportData.summary.unknown_dates)} comentarios del histórico sin fecha interpretable · {metric(reportData.summary.exact_coordinates_verified)} coordenadas exactas verificadas.</p>
        <p>Los filtros del mapa cambian los puntos y sus conteos. La bandeja de comentarios sin ubicación sigue el rango y la búsqueda.</p>
      </section>}
      <div className={styles['map-layout']}>
        {/* ─── Sidebar de Filtros Completos ─── */}
        <aside className={styles['map-sidebar']}>
          <div className={styles['sidebar-header']}>
            <button type="button" className={styles['mobile-filter-toggle']} aria-expanded={filtersOpen} aria-controls="map-territorial-filters" onClick={() => setFiltersOpen(value => !value)}><Layers size={18} /><span>Filtros territoriales</span><ChevronDown size={16} /></button>
            <div className={styles['sidebar-title']}>
              <Layers size={18} style={{ color: 'var(--blue-600)' }} />
              <span>Filtros Territoriales</span>
            </div>
            <button type="button" className={styles['clear-btn']} onClick={handleResetFilters} title="Limpiar todos los filtros">
              <RotateCcw size={12} style={{ display: 'inline', marginRight: 4 }} />
              Limpiar
            </button>
          </div>

          <div id="map-territorial-filters" className={`${styles['filter-contents']} ${filtersOpen ? styles['filters-open'] : ''}`}>
            <div className={styles['filter-group']}>
              <label htmlFor="map-search">Buscar menciones</label>
              <div className={styles['search-input-wrap']}>
                <Search size={16} aria-hidden="true" />
                <input id="map-search" type="search" maxLength={200} placeholder="Palabra, barrio o código…" value={search}
                  onChange={event => { setSearch(event.target.value); setSelectedId(null); }} />
              </div>
            </div>

            <div className={styles['filter-group']}>
              <strong id="map-priority-label">Prioridad registrada</strong>
              <div className={styles['priority-pills']} role="group" aria-labelledby="map-priority-label" aria-describedby="map-priority-scope">
                <button type="button" className={`${styles['pill-btn']} ${filters.priority === 'all' ? styles.active : ''}`}
                  aria-pressed={filters.priority === 'all'} onClick={() => changeFilter('priority', 'all')}>
                  <span>Todos</span><span className={styles['pill-count']}>{reportData ? metric(allPriorities) : '—'}</span>
                </button>
                {PRIORITIES.filter(priority => priority !== 'Crítica' || facets.priority.has(priority) || filters.priority === priority).map(priority => (
                  <button key={priority} type="button" className={`${styles['pill-btn']} ${filters.priority === priority ? styles.active : ''}`}
                    aria-pressed={filters.priority === priority} onClick={() => changeFilter('priority', priority)}>
                    <span><i className={styles['priority-dot']} style={{ backgroundColor: mapPriorities[priority].color }} aria-hidden="true" />
                      {priority === 'Sin determinar' ? 'Sin prioridad' : priority}
                    </span>
                    <span className={styles['pill-count']}>{reportData ? metric(facets.priority.get(priority) ?? 0) : '—'}</span>
                  </button>
                ))}
              </div>
              <small id="map-priority-scope">Cada conteo combina la prioridad con los demás filtros activos.</small>
            </div>

            {filterSelect('category', 'Categoría', 'Todas las categorías')}
            {filterSelect('zone', 'Comuna o corregimiento', 'Toda Neiva', zoneLabels)}
            {filterSelect('neighborhood', 'Barrio o lugar', 'Todos los lugares')}
            {filterSelect('source', 'Canal de origen', 'Todos los canales')}
            {filterSelect('status', 'Estado registrado', 'Todos los estados')}

            {topBarrios.length > 0 && <div className={styles['top-barrios-box']}>
              <div className={styles['rank-title']}><TrendingUp size={15} aria-hidden="true" />Lugares con más menciones</div>
              <div className={styles['barrios-scroll-list']}>
                {topBarrios.map(([name, count]) => <button key={name} type="button"
                  className={`${styles['barrio-item-btn']} ${filters.neighborhood === name ? styles.active : ''}`}
                  aria-pressed={filters.neighborhood === name}
                  onClick={() => changeFilter('neighborhood', filters.neighborhood === name ? 'all' : name)}>
                  <span>{name}</span><strong>{metric(count)}</strong>
                </button>)}
              </div>
            </div>}
          </div>
        </aside>

        {/* ─── Contenedor del Mapa ─── */}
        <div className={styles['map-content']}>
          {/* Barra superior de métricas en vivo */}
          <div className={styles['map-stats-bar']} role="status">
            <div className={styles['stats-badges']}>
              {reportData ? <>
                <span><strong>{metric(filteredIncidents.length)} de {metric(incidents.length)}</strong> menciones localizadas</span>
                {filteredIncidents.length > 0 ? <span>{metric(filteredIncidents.filter(point => !point.case_id).length)} sin expediente vinculado</span>
                  : <span>Sin menciones para estos filtros</span>}
              </> : <span>{mapError ? 'Datos del mapa no disponibles' : 'Consultando menciones…'}</span>}
            </div>
          </div>

          {/* Mapa de Leaflet */}
          <ThermometerMap
            incidents={filteredIncidents}
            selectedIncident={selectedIncident}
            onSelectIncident={(inc) => setSelectedId(inc.id)}
            center={currentZoneSettings.center}
            zoom={currentZoneSettings.zoom}
          />

          {/* Tarjeta flotante de incidente seleccionado */}
          {selectedIncident && (
            <div className={styles['incident-card']}>
              <div className={styles['incident-card-header']}>
                <span className={mapPriorities[selectedIncident.priority].badge}>
                  {mapPriorities[selectedIncident.priority].label}
                </span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{selectedIncident.id}</span>
                <button
                  className={styles['close-card-btn']}
                  onClick={() => setSelectedId(null)}
                  title="Cerrar detalle"
                >
                  <X size={16} />
                </button>
              </div>

              <h3 className={styles['incident-card-title']}>{selectedIncident.title}</h3>
              {(() => {
                const parts = (selectedIncident.description || '').split('[Argumento Geográfico]:');
                const commentBody = parts[0]?.trim();
                const geoArgument = parts[1]?.trim();
                return (
                  <>
                    <p className={styles['incident-card-desc']}>
                      {commentBody ? String.fromCharCode(34) + commentBody + String.fromCharCode(34) : selectedIncident.description}
                    </p>
                    {geoArgument && (
                      <div style={{
                        background: 'rgba(37, 99, 235, 0.12)',
                        border: '1px solid rgba(59, 130, 246, 0.35)',
                        borderRadius: '8px',
                        padding: '8px 12px',
                        fontSize: '0.8rem',
                        color: '#93c5fd',
                        margin: '10px 0',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px'
                      }}>
                        <span style={{ fontSize: '1.1rem' }}>📍</span>
                        <div>
                          <span style={{ fontWeight: 700, color: 'var(--text-link)', display: 'block', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            Referencia textual por confirmar
                          </span>
                          <span>{geoArgument}</span>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                <span className="badge-tag">📍 {selectedIncident.neighborhood}</span>
                <span className="badge-tag">{selectedIncident.category}</span>
                <span className="badge-tag">📡 {selectedIncident.source}</span>
                <span className="badge-blue">🔥 {selectedIncident.reportsCount} menciones capturadas</span>
              </div>

              <div className={periodStyles.review}><p><strong>Fecha del comentario:</strong> {selectedIncident.dateTime}</p><p><strong>Lugar mencionado:</strong> {selectedIncident.evidence_text}</p><p>{selectedIncident.location_note}</p><p>{selectedIncident.municipality} · {selectedIncident.municipality_explicit?'Neiva aparece en el comentario':'El municipio no aparece explícitamente en el comentario'}</p><h3>Acciones de verificación y atención</h3><ol>{selectedIncident.decision_support?.map(action=><li key={action}>{action}</li>)}</ol>{selectedIncident.source_url&&<a href={selectedIncident.source_url} target="_blank" rel="noopener noreferrer">Consultar comentario o publicación de origen ↗</a>}</div>
              <div className={styles['incident-card-footer']}>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  Estado: <strong>{selectedIncident.status}</strong>
                </span>
                <Link
                  href={selectedIncident.case_id ? '/cases/'+selectedIncident.case_id : selectedIncident.source_url || '#'}
                  className="btn-primary"
                  style={{ padding: '6px 14px', fontSize: '0.8125rem' }}
                >
                  {selectedIncident.case_id?'Ver expediente':'Consultar origen'} <ArrowUpRight size={14} />
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
      {reportData&&<>
        <TemporalDetail key={scope} title="Menciones localizadas por semana y día" unitLabel="menciones" data={filteredTimeline} range={range} onPeriodChange={changeRange}/>
        <section className={periodStyles.panel}>
          <h2>Comentarios sin ubicación por confirmar ({metric(reportData.unlocated_total)})</h2>
          <p>Comentarios del rango y la búsqueda que están pendientes de ubicación.</p>
          {unlocatedLoading && <LoadingNotice label="Cargando comentarios sin ubicación…" />}
          {snapshot?.page === unlocatedPage && reportData.unlocated.map(row=><details className={periodStyles.review} key={row.id}>
            <summary>{row.category} · {row.date_time||'Sin fecha'} · {row.title}</summary>
            <p>{row.description}</p><p>{row.reason}</p>
            {row.source_url&&<a href={row.source_url} target="_blank" rel="noopener noreferrer">Revisar origen ↗</a>}
            {row.case_id&&<Link href={'/cases/'+row.case_id}>Ver expediente</Link>}
          </details>)}
          {reportData.unlocated_total>PAGE_SIZE&&<div className={periodStyles.controls}>
            <button type="button" className="btn-secondary" disabled={!unlocatedPage||unlocatedLoading} onClick={()=>setUnlocatedPage(unlocatedPage-1)}>Anteriores sin ubicación</button>
            {snapshot?.page === unlocatedPage && <span>{metric(unlocatedPage*PAGE_SIZE+1)}–{metric(Math.min((unlocatedPage+1)*PAGE_SIZE,reportData.unlocated_total))} de {metric(reportData.unlocated_total)}</span>}
            <button type="button" className="btn-secondary" disabled={(unlocatedPage+1)*PAGE_SIZE>=reportData.unlocated_total||unlocatedLoading} onClick={()=>setUnlocatedPage(unlocatedPage+1)}>Siguientes sin ubicación</button>
          </div>}
        </section>
      </>}
    </div>
  );
}
