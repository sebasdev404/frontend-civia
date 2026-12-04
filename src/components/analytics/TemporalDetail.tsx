'use client';
import {useState} from 'react';
import {DateRange,TemporalData,endOfWeek} from '@/lib/periods';
import { ComparisonTotal } from './ComparisonTotal';
import styles from './PeriodAnalysis.module.scss';

export default function TemporalDetail({data,onPeriodChange,title='Detalle de la conversación',unitLabel='comentarios',range}:{data:TemporalData;onPeriodChange?:(range:DateRange)=>void;title?:string;unitLabel?:'comentarios'|'menciones';range?:DateRange}) {
  const [unit,setUnit]=useState<'daily'|'weekly'>('weekly'),[page,setPage]=useState(0);
  const rows=[...(data[unit]||[])].reverse(),size=12;
  const showStances=unitLabel==='comentarios';
  const showEmoji=showStances&&rows.some(row=>row.emoji_only);
  const showSymbols=showStances&&rows.some(row=>row.symbols_only);
  const activePage=Math.min(page,Math.max(0,Math.ceil(rows.length/size)-1));
  const total = rows.reduce((sum, row) => sum + row.comments, 0);
  return <section className={styles.panel}>
    <div className={styles.controls}><h2>{title}</h2><label>Agrupar<select value={unit} onChange={e=>{setUnit(e.target.value as 'daily'|'weekly');setPage(0);}}><option value="weekly">Por semana</option><option value="daily">Por día</option></select></label></div>
    <ComparisonTotal label={`Total de ${unitLabel} con fecha`} value={total} />
    <p>Semanas de lunes a domingo. La tabla muestra fechas con {unitLabel} en la captura. {data.unknown_dates?`${data.unknown_dates.toLocaleString('es-CO')} ${unitLabel} del histórico carecen de fecha interpretable.`:''}</p>
    <div className={styles.scroll} role="region" aria-label="Detalle por fecha" tabIndex={0}>
      <table style={showStances ? undefined : { minWidth: 290 }}>
        <thead><tr>
          <th scope="col">{unit==='weekly'?'Semana desde':'Día'}</th>
          <th scope="col">{showStances ? 'Comentarios' : 'Menciones'}</th>
          {showStances && <><th scope="col">A favor</th><th scope="col">Críticas</th><th scope="col">Mixtos</th><th scope="col">Sin postura</th><th scope="col">Por revisar</th></>}
          {showEmoji&&<th scope="col">Solo emojis</th>}{showSymbols&&<th scope="col">Solo signos</th>}
          <th scope="col">{showStances ? 'Temas clasificados' : 'Categorías registradas'}</th>
        </tr></thead>
        <tbody>{rows.slice(activePage*size,(activePage+1)*size).map(row=>{
          const end = unit==='weekly'?endOfWeek(row.date):row.date;
          const selectedRange = {
            date_from: range?.date_from && range.date_from > row.date ? range.date_from : row.date,
            date_to: range?.date_to && range.date_to < end ? range.date_to : end,
          };
          return <tr key={row.date}>
            <td>{onPeriodChange?<button type="button" className="btn-ghost" onClick={()=>onPeriodChange(selectedRange)}>{row.date}</button>:row.date}</td>
            <td>{row.comments}</td>
            {showStances && <><td>{row.support||0}</td><td>{row.criticism||0}</td><td>{row.mixed||0}</td><td>{row.neutral||0}</td><td>{row.review||0}</td></>}
            {showEmoji&&<td>{row.emoji_only||0}</td>}{showSymbols&&<td>{row.symbols_only||0}</td>}
            <td>{Object.entries(row.topics).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([label,count])=>`${label} (${count})`).join(' · ')}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    {!rows.length&&<p>No hay {unitLabel} con fecha en este período.</p>}
    {rows.length>size&&<div className={styles.controls}><button type="button" className="btn-secondary" disabled={!activePage} onClick={()=>setPage(activePage-1)}>Fechas más recientes</button><span>{activePage*size+1}–{Math.min((activePage+1)*size,rows.length)} de {rows.length}</span><button type="button" className="btn-secondary" disabled={(activePage+1)*size>=rows.length} onClick={()=>setPage(activePage+1)}>Fechas anteriores</button></div>}
  </section>;
}
