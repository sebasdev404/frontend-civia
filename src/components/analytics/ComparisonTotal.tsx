import { metric } from '@/lib/analytics';
import styles from './ComparisonTotal.module.scss';

export function ComparisonTotal({ label, value }: { label: string; value: number | null }) {
  return <div className={styles.total}>
    <span>{label}</span>
    <strong>{value == null ? 'No disponible' : metric(value)}</strong>
  </div>;
}
