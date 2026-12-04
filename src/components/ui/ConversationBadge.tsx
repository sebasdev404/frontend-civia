import type { ConversationAnalysis, ConversationContentKind, ConversationReviewReason } from '@/lib/api/client';
import { emotionName } from '@/lib/emotions';
import { EmotionBadge } from './EmotionBadge';

export const stanceLabels = {
  support: 'A favor de Johan', criticism: 'Crítica a Johan', mixed: 'Postura mixta',
  neutral: 'Sin postura frente a Johan', unclear: 'Por aclarar',
};

export const contentLabels: Record<ConversationContentKind, string> = {
  text: 'Texto', text_with_emoji: 'Texto con emojis', emoji_only: 'Solo emojis', symbols_only: 'Solo signos o símbolos',
};

export const reviewLabels: Record<ConversationReviewReason, string> = {
  pending_analysis: 'Pendiente de análisis',
  pending_without_video_context: 'Pendiente · Video sin resumen o transcripción',
  ambiguous_stance: 'Postura ambigua',
  implicit_stance: 'Posible postura implícita',
  low_confidence: 'Baja confianza del modelo',
  model_review: 'Marcado para revisión por el modelo',
};

export function ConversationBadge({ analysis }: { analysis?: ConversationAnalysis }) {
  const review = !analysis || analysis.needs_review;
  const stance = analysis?.stance;
  const kind = analysis?.content_kind;
  const reason = analysis?.review_reason ? reviewLabels[analysis.review_reason] : null;
  const label = analysis?.status === 'not_applicable' && kind ? `${contentLabels[kind]} · Sin postura asignada`
    : analysis?.status === 'pending' || !analysis ? reason ?? 'Sin analizar'
    : review ? `Por revisar${reason ? ` · ${reason}` : ''}`
    : stance ? stanceLabels[stance] : 'Sin postura asignada';
  const color = review || !stance ? 'var(--text-secondary)' : stance === 'support' ? 'var(--emerald-600)' : stance === 'criticism' ? 'var(--red-600)' : 'var(--blue-600)';
  return (
    <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 6 }}>
      <span title={analysis?.explanation || 'Falta analizar el comentario con el contexto de su publicación.'}
        style={{ border: '1px solid var(--border)', borderRadius: 6, padding: '5px 8px', fontSize: 13, lineHeight: 1.6, color }}>
        {label}
        {kind === 'text_with_emoji' && <> · {contentLabels[kind]}</>}
      </span>
      {analysis?.status === 'analyzed' && <EmotionBadge name={emotionName(analysis.emotion)} />}
    </span>
  );
}
