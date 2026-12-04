'use client';
import { LoadingNotice } from '@/components/ui/LoadingNotice';
import {useEffect,useState} from 'react';
import {API} from '@/lib/api/client';
import {useAuth} from '@/context/AuthContext';
import {DateRange,periodParams} from '@/lib/periods';
import {metric} from '@/lib/analytics';
import styles from './PeriodAnalysis.module.scss';
const TYPES:Record<string,string>={LIKE:'Me gusta',LOVE:'Me encanta',CARE:'Me importa',HAHA:'Me divierte',WOW:'Me asombra',SAD:'Me entristece',ANGRY:'Me enoja'};
interface ReactionPost {post_id:string;title:string;source_url:string|null;published_at:string;total:number|null;by_type:Record<string,number>;type_coverage:string;support_interpreted:number;criticism_interpreted:number;unclassified:number|null;review:{mapping:Record<string,string>;reason:string;revision:string}}
interface ReactionData {items:ReactionPost[];total_posts:number;summary:{reported_reactions:number|null;support_interpreted:number;criticism_interpreted:number;unclassified:number;posts_without_total:number};note:string;period:{basis:string}}

function Review({post,onSaved}:{post:ReactionPost;onSaved:()=>void}) {
  const [mapping,setMapping]=useState(post.review.mapping),[reason,setReason]=useState(post.review.reason),[busy,setBusy]=useState(false),[error,setError]=useState('');
  return <form onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{await API.conversation.reviewReactions(post.post_id,{mapping:Object.fromEntries(Object.keys(TYPES).map(type=>[type,mapping[type]||'undetermined'])),reason,expected_revision:post.review.revision});onSaved();}catch(err){setError(err instanceof Error?err.message:'No se pudo guardar');}finally{setBusy(false);}}}>
    <div className={styles.controls}>{Object.entries(TYPES).map(([type,label])=><label key={type}>{label} ({metric(post.by_type[type])})<select disabled={busy} value={mapping[type]||'undetermined'} onChange={e=>setMapping({...mapping,[type]:e.target.value})}><option value="undetermined">Sin determinar</option><option value="support">Apoyo interpretado</option><option value="criticism">Crítica interpretada</option></select></label>)}</div>
    <label>Justificación basada en la publicación<textarea required minLength={15} maxLength={2000} rows={3} disabled={busy} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Explica a qué o a quién se dirige la reacción y por qué esta interpretación es pertinente. Si es ambiguo, conserva Sin determinar."/></label>
    {error&&<p role="alert">{error}</p>}<button type="submit" className="btn-primary" disabled={busy||reason.trim().length<15}>{busy?'Guardando…':'Guardar interpretación'}</button>
  </form>;
}

export default function ReactionOpinion({range,postId}:{range:DateRange;postId:string}) {
  const {user}=useAuth();const canReview=user?.role==='ADMIN'||user?.role==='SECRETARIO';
  const [data,setData]=useState<ReactionData|null>(null),[offset,setOffset]=useState(0),[error,setError]=useState(''),[revision,setRevision]=useState(0);
  const [notice,setNotice]=useState('');
  // eslint-disable-next-line react-hooks/set-state-in-effect -- External scope changes invalidate the stored snapshot.
  useEffect(()=>{const controller=new AbortController();setData(null);setError('');const params=periodParams({date_from:range.date_from,date_to:range.date_to});if(postId)params.set('post_id',postId);params.set('offset',String(offset));params.set('limit','6');API.conversation.getReactions(params,controller.signal).then(value=>{if(!controller.signal.aborted)setData(value);}).catch(err=>{if(!controller.signal.aborted)setError(err instanceof Error?err.message:'No se pudieron consultar reacciones');});return()=>controller.abort();},[range.date_from,range.date_to,postId,offset,revision]);
  return <section className={styles.panel}><h2>Reacciones a las publicaciones</h2><p>Las fechas seleccionan publicaciones. Los conteos son acumulados guardados: Meta no aporta aquí cuándo ocurrió cada reacción. Un enojo puede dirigirse al problema denunciado.</p>
    {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}{!data&&!error&&<LoadingNotice label="Consultando reacciones guardadas…" />}
    {data&&<><div className={styles.metrics}><div>Total de reacciones conocidas<strong>{data.summary.reported_reactions == null ? 'No disponible' : metric(data.summary.reported_reactions)}</strong></div><div>Apoyo interpretado<strong>{metric(data.summary.support_interpreted)}</strong></div><div>Crítica interpretada<strong>{metric(data.summary.criticism_interpreted)}</strong></div><div>Sin interpretación, con total conocido<strong>{metric(data.summary.unclassified)}</strong></div></div><p>{data.note} {data.summary.posts_without_total} publicaciones sin total disponible.</p>
      {data.items.map(post=><details key={post.post_id} className={styles.review}><summary>{post.title} · {metric(post.total)} reacciones</summary><p>{post.published_at} · Tipos: {post.type_coverage==='available'?'captura disponible':post.type_coverage==='inconsistent'?'conteos inconsistentes; no se asignan apoyos ni críticas':'captura parcial o no disponible'}</p>{post.source_url&&<a href={post.source_url} target="_blank" rel="noopener noreferrer">Revisar publicación original ↗</a>}<p>{Object.entries(post.by_type).map(([type,count])=>`${TYPES[type]||type}: ${count}`).join(' · ')||'No hay desglose de tipos disponible.'}</p><p>Apoyo interpretado: {post.support_interpreted} · Crítica interpretada: {post.criticism_interpreted} · Sin determinar: {metric(post.unclassified)}</p>{post.review.reason&&<p>Justificación registrada: {post.review.reason}</p>}{canReview?<Review key={post.review.revision} post={post} onSaved={()=>{setNotice('Interpretación guardada. Los conteos se actualizaron con la justificación registrada.');setRevision(value=>value+1);}}/>:<p>La revisión por publicación corresponde a Administrador o Secretaría.</p>}</details>)}
      {!data.items.length&&<p>No hay publicaciones en el período seleccionado.</p>}
      {data.total_posts>6&&<div className={styles.controls}><button type="button" className="btn-secondary" disabled={!offset} onClick={()=>setOffset(offset-6)}>Anteriores</button><span>{offset+1}–{Math.min(offset+6,data.total_posts)} de {data.total_posts} publicaciones</span><button type="button" className="btn-secondary" disabled={offset+6>=data.total_posts} onClick={()=>setOffset(offset+6)}>Siguientes</button></div>}
    </>}
  </section>;
}
