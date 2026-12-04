'use client';
import {useState} from 'react';
import {DateRange,TemporalData,endOfWeek} from '@/lib/periods';
import styles from './PeriodAnalysis.module.scss';

export default function TemporalDetail({data,onPeriodChange,title='Detalle de la conversación'}:{data:TemporalData;onPeriodChange?:(range:DateRange)=>void;title?:string}) {
  const [unit,setUnit]=useState<'daily'|'weekly'>('weekly'),[page,setPage]=useState(0);
  const rows=[...(data[unit]||[])].reverse(),size=12;
  const activePage=Math.min(page,Math.max(0,Math.ceil(rows.length/size)-1));
  return <section className={styles.panel}>
    <div className={styles.controls}><h2>{title}</h2><label>Agrupar<select value={unit} onChange={e=>{setUnit(e.target.value as 'daily'|'weekly');setPage(0);}}><option value="weekly">Por semana</option><option value="daily">Por día</option></select></label></div>
    <p>Semanas de lunes a domingo. Se muestran fechas con comentarios capturados; los huecos no demuestran ausencia de conversación. {data.unknown_dates?`${data.unknown_dates.toLocaleString('es-CO')} comentarios del histórico no tienen fecha interpretable y no se asignan a un rango.`:''}</p>
    <div className={styles.scroll} role="region" aria-label="Detalle por fecha" tabIndex={0}><table><thead><tr><th>{unit==='weekly'?'Semana desde':'Día'}</th><th>Comentarios</th><th>A favor</th><th>Críticas</th><th>Mixtos</th><th>Neutrales</th><th>Por revisar</th><th>Temas registrados</th></tr></thead><tbody>{rows.slice(activePage*size,(activePage+1)*size).map(row=><tr key={row.date}><td>{onPeriodChange?<button type="button" className="btn-ghost" onClick={()=>onPeriodChange({date_from:row.date,date_to:unit==='weekly'?endOfWeek(row.date):row.date})}>{row.date}</button>:row.date}</td><td>{row.comments}</td><td>{row.support||0}</td><td>{row.criticism||0}</td><td>{row.mixed||0}</td><td>{row.neutral||0}</td><td>{row.review||0}</td><td>{Object.entries(row.topics).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([label,count])=>`${label} (${count})`).join(' · ')}</td></tr>)}</tbody></table></div>
    {!rows.length&&<p>No hay comentarios con fecha en este período.</p>}
    {rows.length>size&&<div className={styles.controls}><button type="button" className="btn-secondary" disabled={!activePage} onClick={()=>setPage(activePage-1)}>Fechas más recientes</button><span>{activePage*size+1}–{Math.min((activePage+1)*size,rows.length)} de {rows.length}</span><button type="button" className="btn-secondary" disabled={(activePage+1)*size>=rows.length} onClick={()=>setPage(activePage+1)}>Fechas anteriores</button></div>}
  </section>;
}
