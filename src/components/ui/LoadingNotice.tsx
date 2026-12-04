import { LoaderCircle } from 'lucide-react';
import styles from './LoadingNotice.module.scss';

export function LoadingNotice({ label, variant = 'panel' }: { label: string; variant?: 'panel' | 'inline' | 'floating' }) {
  return <div className={`${styles.notice} ${styles[variant]}`} role="status">
    <LoaderCircle size={18} className={styles.icon} aria-hidden="true" />
    <span>{label}</span>
  </div>;
}
