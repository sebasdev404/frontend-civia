'use client';
import { LoadingNotice } from '@/components/ui/LoadingNotice';
import {useEffect,useRef,useState} from 'react';
import {API} from '@/lib/api/client';
import {ComparisonData,ComparisonUnit,DateRange} from '@/lib/periods';
import { ComparisonTotal } from './ComparisonTotal';
import styles from './PeriodAnalysis.module.scss';

const units={month:{plural:'meses',single:'mes',field:'Mes',input:'month'},week:{plural:'semanas',single:'semana',field:'Semana',input:'week'},day:{plural:'fechas',single:'fecha',field:'Fecha',input:'date'}} as const;
const LIMIT=60;
function displayPeriod(key:string,unit:ComparisonUnit){
  if(unit==='week')return `Semana ${key.slice(6)} de ${key.slice(0,4)}`;
  const date=new Date(`${key}${unit==='month'?'-01':''}T12:00:00Z`);
  return new Intl.DateTimeFormat('es-CO',{...(unit==='day'?{day:'numeric' as const}:{}),month:'short',year:'numeric',timeZone:'UTC'}).format(date);
}

export default function PeriodComparison({postId='',onPeriodChange,embedded=false}:{postId?:string;onPeriodChange:(range:DateRange)=>void;embedded?:boolean}) {
  const [unit,setUnit]=useState<ComparisonUnit>('day'),[value,setValue]=useState(''),[selected,setSelected]=useState<string[]>([]);
  const [data,setData]=useState<ComparisonData|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false);
  const request=useRef<AbortController|null>(null);
  const labels=units[unit];
  const showEmoji=data?.periods.some(row=>row.emoji_only);
  const showSymbols=data?.periods.some(row=>row.symbols_only);
  useEffect(()=>{
    // eslint-disable-next-line react-hooks/set-state-in-effect -- A different publication needs a new explicit query.
    setData(null);setError('');setLoading(false);
    return()=>request.current?.abort();
  },[postId]);
  function invalidate(){request.current?.abort();setData(null);setError('');setLoading(false);}
  function add(){if(!value||selected.includes(value)||selected.length>=LIMIT)return;invalidate();setSelected([...selected,value].sort());setValue('');}
  async function compare(){
    if(!selected.length)return;
    request.current?.abort();const controller=new AbortController();request.current=controller;
    setLoading(true);setData(null);setError('');
    try{const result=await API.conversation.comparePeriods(unit,selected,postId,controller.signal);if(!controller.signal.aborted)setData(result);}
    catch(err){if(!controller.signal.aborted)setError(err instanceof Error?err.message:'No se pudieron consultar las fechas');}
    finally{if(!controller.signal.aborted)setLoading(false);}
  }
  return <section className={embedded?styles.embedded:styles.panel} aria-label="Comparar fechas">
    <h2>Elige qué fechas comparar</h2>
    <p>Añade una fecha para consultarla o varias para compararlas, aunque sean de distintos meses o años. Puedes seleccionar hasta {LIMIT} {labels.plural}.</p>
    <form className={`${styles.controls} ${styles.comparisonControls}`} onSubmit={e=>{e.preventDefault();add();}}>
      <label>Comparar por<select value={unit} onChange={e=>{invalidate();setUnit(e.target.value as ComparisonUnit);setSelected([]);setValue('');}}><option value="day">Días específicos</option><option value="week">Semanas</option><option value="month">Meses</option></select></label>
      <label>{labels.field} para añadir<input key={unit} type={labels.input} value={value} onChange={e=>setValue(e.target.value)} required/></label>
      <button type="submit" className="btn-secondary" disabled={!value||selected.includes(value)||selected.length>=LIMIT}>Añadir {labels.single}</button>
    </form>
    {unit==='week'&&<p>Se comparan semanas completas de lunes a domingo; los resultados muestran sus fechas de inicio y fin.</p>}
    {unit==='day'&&!selected.length&&<p>Por ejemplo: 1 ene 2026, 1 ene 2025 y 1 feb 2026. Añade cada fecha por separado.</p>}
    <div className={styles.selection} aria-label="Fechas seleccionadas">
      <strong>{labels.plural[0].toUpperCase()+labels.plural.slice(1)} seleccionadas ({selected.length})</strong>
      {selected.length?<div className={styles.chips}>{selected.map(key=><button type="button" className="btn-secondary" key={key} aria-label={`Quitar ${displayPeriod(key,unit)}`} onClick={()=>{invalidate();setSelected(selected.filter(period=>period!==key));}}>{displayPeriod(key,unit)} <span aria-hidden="true">×</span></button>)}</div>:<p>Todavía no has añadido ninguna {labels.single}.</p>}
    </div>
    <div className={styles.controls}>
      <button type="button" className="btn-primary" disabled={!selected.length||loading} onClick={()=>void compare()}>{loading?'Consultando…':`${selected.length===1?'Consultar '+labels.single:'Comparar '+labels.plural}${selected.length?' ('+selected.length+')':''}`}</button>
      {!!selected.length&&<button type="button" className="btn-ghost" onClick={()=>{invalidate();setSelected([]);}}>Limpiar selección</button>}
    </div>
    <p>Se cuentan comentarios de Facebook por su fecha en Colombia{postId?', solo de la publicación seleccionada':', de todas las publicaciones'}. El rango Desde / Hasta no limita esta comparación. Apoyos y críticas excluyen pendientes y ambiguos.</p>
    {loading&&<LoadingNotice label={`Consultando ${selected.length} ${selected.length===1?labels.single:labels.plural}…`} />}{error&&<p role="alert">{error}</p>}
    {data&&<>
      <h3>{data.periods.length===1?'Resultado de la consulta':'Resultados de la comparación'}</h3>
      <ComparisonTotal label="Total de comentarios de las fechas seleccionadas" value={data.periods.reduce((sum, row) => sum + row.comments, 0)} />
      {!!data.unknown_dates&&<p>{data.unknown_dates.toLocaleString('es-CO')} comentarios del histórico sin fecha interpretable no se asignan a estas fechas.</p>}
      <div className={styles.scroll} role="region" aria-label="Comparación de períodos" tabIndex={0}><table>
        <thead><tr><th>{labels.field}</th><th>Capturados</th><th>A favor</th><th>Críticas</th><th>Mixtos</th><th>Sin postura</th><th>Por revisar</th>{showEmoji&&<th>Solo emojis</th>}{showSymbols&&<th>Solo signos</th>}{data.periods.length>1&&<th>Cambio de volumen</th>}</tr></thead>
        <tbody>{data.periods.map((row,index)=>{const previous=data.periods[index-1];return <tr key={row.key}>
          <td style={{minWidth:190}}><button type="button" className="btn-ghost" onClick={()=>onPeriodChange({date_from:row.date_from,date_to:row.date_to})}>{displayPeriod(row.key,unit)}</button>{unit!=='day'&&<div><span style={{whiteSpace:'nowrap'}}>{row.date_from}</span> → <span style={{whiteSpace:'nowrap'}}>{row.date_to}</span></div>}</td>
          <td>{row.comments}</td><td>{row.support}</td><td>{row.criticism}</td><td>{row.mixed}</td><td>{row.neutral}</td><td>{row.review}</td>
          {showEmoji&&<td>{row.emoji_only??0}</td>}{showSymbols&&<td>{row.symbols_only??0}</td>}
          {data.periods.length>1&&<td>{!previous?'Base de comparación':previous.comments===0?'Sin base anterior':`${((row.comments-previous.comments)*100/previous.comments).toFixed(1)} % frente a ${displayPeriod(previous.key,unit)}`}</td>}
        </tr>})}</tbody>
      </table></div><p>Resultados ordenados por fecha. El cambio de volumen compara cada fila con la anterior. Pulsa una fecha para abrir su detalle en esta vista.</p>
    </>}
  </section>;
}
