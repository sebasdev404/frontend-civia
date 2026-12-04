'use client';
import {DateRange} from '@/lib/periods';
import PeriodFilter from './PeriodFilter';
import PeriodComparison from './PeriodComparison';
import styles from './PeriodAnalysis.module.scss';

export type AnalysisDateMode='range'|'compare';
export default function AnalysisDateControls({mode,onModeChange,value,onChange,basis,postId='',compact=false}:{mode:AnalysisDateMode;onModeChange:(mode:AnalysisDateMode)=>void;value:DateRange;onChange:(value:DateRange)=>void;basis?:string;postId?:string;compact?:boolean}){
  return <section className={compact ? `${styles.panel} ${styles.compact}` : styles.panel} data-mode={mode} aria-label="Fechas de análisis">
    <div className={styles.modeSwitch} role="group" aria-label="Cómo consultar las fechas">
      <button type="button" className={mode==='range'?'btn-primary':'btn-secondary'} aria-pressed={mode==='range'} onClick={()=>onModeChange('range')}>Filtrar por rango</button>
      <button type="button" className={mode==='compare'?'btn-primary':'btn-secondary'} aria-pressed={mode==='compare'} onClick={()=>onModeChange('compare')}>Comparar fechas</button>
    </div>
    <div hidden={mode!=='range'}>
      {!compact && <><h2>Consulta un rango continuo</h2><p>Selecciona el inicio y el fin del período que quieres ver.</p></>}
      <PeriodFilter embedded compact={compact} key={'range-'+value.date_from+value.date_to} value={value} onChange={onChange} basis={basis}/>
    </div>
    <div hidden={mode!=='compare'}><PeriodComparison embedded postId={postId} onPeriodChange={range=>{onChange(range);onModeChange('range');}}/></div>
  </section>;
}
