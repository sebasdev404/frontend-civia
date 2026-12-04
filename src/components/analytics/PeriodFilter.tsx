'use client';
import {useState} from 'react';
import {DateRange,EMPTY_RANGE} from '@/lib/periods';
import styles from './PeriodAnalysis.module.scss';

export default function PeriodFilter({value,onChange,basis='Fecha del comentario',disabled=false,embedded=false,compact=false}:{value:DateRange;onChange:(value:DateRange)=>void;basis?:string;disabled?:boolean;embedded?:boolean;compact?:boolean}) {
  const [draft,setDraft]=useState(value);
  const invalid=Boolean(draft.date_from&&draft.date_to&&draft.date_from>draft.date_to);
  const dirty=draft.date_from!==value.date_from||draft.date_to!==value.date_to;
  return <section className={embedded?styles.embedded:styles.panel} aria-label="Rango de fechas">
    <form className={styles.controls} onSubmit={e=>{e.preventDefault();if(!invalid)onChange(draft);}}>
      <label>Desde<input type="date" value={draft.date_from} max={draft.date_to||undefined} disabled={disabled} onChange={e=>setDraft({...draft,date_from:e.target.value})}/></label>
      <label>Hasta<input type="date" value={draft.date_to} min={draft.date_from||undefined} disabled={disabled} onChange={e=>setDraft({...draft,date_to:e.target.value})}/></label>
      <button type="submit" className="btn-primary" disabled={disabled||invalid}>Aplicar fechas</button>
      <button type="button" className="btn-secondary" disabled={disabled} onClick={()=>{setDraft(EMPTY_RANGE);onChange(EMPTY_RANGE);}}>Todo el histórico</button>
    </form>
    {dirty&&<p role="status"><strong>Hay cambios sin aplicar.</strong> Pulsa Aplicar fechas para actualizar los resultados.</p>}
    {compact ? (
      <p className={styles.filterScope} aria-live="polite">
        <strong>{value.date_from || value.date_to ? 'Rango de fechas aplicado' : 'Mostrando todo el histórico'}</strong>
      </p>
    ) : <p>{basis} · hora de Colombia · ambos días incluidos. Aplicado: {value.date_from||'inicio del histórico'} → {value.date_to||'último dato disponible'}.</p>}
    {invalid&&<p role="alert">La fecha inicial debe ser anterior o igual a la final.</p>}
  </section>;
}
