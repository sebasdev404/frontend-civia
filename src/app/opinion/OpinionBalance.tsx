import Link from 'next/link';
import dashboard from '@/components/analytics/AnalyticsDashboard.module.scss';
import { metric } from '@/lib/analytics';
import type { ConversationAudience, ConversationBreakdown } from '@/lib/api/client';
import { audienceLabels, opinionCommentsHref, type OpinionScope } from '@/lib/opinion-navigation';
import { EMPTY_RANGE } from '@/lib/periods';
import styles from './opinion.module.scss';

const percentage = new Intl.NumberFormat('es-CO', { style: 'percent', maximumFractionDigits: 1 });
const rows = [
  ['support', 'A favor'],
  ['criticism', 'En contra'],
  ['mixed', 'Mixtos'],
  ['neutral', 'Sin postura'],
  ['pending', 'Pendientes de análisis'],
  ['uncertain', 'Análisis por revisar'],
  ['emoji_only', 'Solo emojis'],
  ['symbols_only', 'Solo signos'],
] as const;
const columns = [
  ['public', 'Otras cuentas', 'Comentarios de otras cuentas'],
  ['page', 'Página de Johan', 'Comentarios de la página de Johan'],
  ['all', 'Total', 'Total entre ambos'],
] as const;

interface Props {
  breakdown: Record<'all' | ConversationAudience, ConversationBreakdown>;
  scope: OpinionScope;
  implicitCount: number;
  undatedCount: number;
}

export default function OpinionBalance({ breakdown, scope, implicitCount, undatedCount }: Props) {
  const { support, criticism } = breakdown.public;
  const decided = support + criticism;
  return <section className={`${dashboard.chart} ${styles.balance}`} aria-labelledby="opinion-balance-heading">
    <div className={styles.balanceSummary}>
      <h2 id="opinion-balance-heading">Balance de opiniones del público</h2>
      <dl className={styles.balanceTotals} aria-label="Suma de comentarios">
        {columns.map(([audience, , label]) => <div key={audience}>
          <dt>{label}</dt>
          <dd>
            {audience === 'page' && <span aria-hidden="true">+</span>}
            {metric(breakdown[audience].total)}
          </dd>
        </div>)}
      </dl>
      <p>{decided ? `Los porcentajes se calculan sobre ${metric(decided)} comentarios a favor o en contra escritos por otras cuentas.` : 'En estas fechas, las otras cuentas aún no tienen comentarios clasificados a favor o en contra.'}</p>

      <div className={styles.balanceCounts}>
        {([[ 'support', 'A favor', support, 'teal' ], [ 'criticism', 'En contra', criticism, 'rose' ]] as const).map(([category, label, count, color]) => (
          <Link key={category} href={opinionCommentsHref(scope, { category, audience: 'public' })} data-color={color} prefetch={false}>
            <span>{label}</span><strong>{metric(count)}</strong>{decided > 0 && <small>{percentage.format(count / decided)}</small>}
          </Link>
        ))}
      </div>
      {decided > 0 && <div className={styles.balanceTrack} aria-hidden="true">
        <span data-color="teal" style={{ flex: support }} /><span data-color="rose" style={{ flex: criticism }} />
      </div>}
      {implicitCount > 0 && <Link href={opinionCommentsHref(scope, { category: 'implicit_stance' })} className={dashboard.chartLink} prefetch={false}>
        Revisar posibles posturas implícitas ({metric(implicitCount)})
      </Link>}
    </div>

    <div className={styles.completeCounts}>
      <h3>Todos los comentarios capturados</h3>
      <table aria-label="Conteo de comentarios por postura y autor">
        <thead><tr><th scope="col">Clasificación</th>{columns.map(([key, label]) => <th key={key} scope="col">{label}</th>)}</tr></thead>
        <tbody>
          {rows.map(([category, label]) => <tr key={category}>
            <th scope="row">{label}</th>
            {columns.map(([audience]) => <td key={audience}>{breakdown[audience][category] > 0 ? <Link
              href={opinionCommentsHref(scope, { category, audience })} prefetch={false}
              aria-label={`${label}, ${audienceLabels[audience]}, ${metric(breakdown[audience][category])} comentarios`}>{metric(breakdown[audience][category])}</Link> : '0'}</td>)}
          </tr>)}
        </tbody>
        <tfoot><tr><th scope="row">Total</th>{columns.map(([audience]) => <td key={audience}>
          <Link href={opinionCommentsHref(scope, { audience })} prefetch={false}
            aria-label={`Total, ${audienceLabels[audience]}, ${metric(breakdown[audience].total)} comentarios`}>{metric(breakdown[audience].total)}</Link>
        </td>)}</tr></tfoot>
      </table>
      {undatedCount > 0 && <p>{metric(undatedCount)} {undatedCount === 1 ? 'comentario sin fecha interpretable' : 'comentarios sin fecha interpretable'}. <Link
        href={opinionCommentsHref({ ...scope, month: 'all', range: EMPTY_RANGE }, { category: 'undated' })} prefetch={false}>Ver comentarios sin fecha</Link>.</p>}
    </div>
  </section>;
}
