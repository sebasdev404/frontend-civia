import type { CSSProperties } from 'react';
import { metric } from '@/lib/analytics';
import { emotionColors, type EmotionName } from '@/lib/emotions';
import styles from './EmotionBadge.module.scss';

export function EmotionBadge({ name, count }: { name: EmotionName; count?: number }) {
  return <span className={styles.badge} style={{ '--emotion-color': emotionColors[name] } as CSSProperties}>
    <span className={styles.swatch} aria-hidden="true" />
    <span>{count === undefined && 'Emoción: '}{name}</span>
    {count !== undefined && <strong>{metric(count)}</strong>}
  </span>;
}
