import type { AnalyticsOverview } from '@/lib/analytics';
import type { TerritorialReport } from '@/components/map/types';
import type { ConsolidatedCaseSummary, ConversationComment, ConversationOverview, MonitoredPostSummary, NewsSource, OpinionModelSettings, PublicationSource, RegionalNews } from '@/lib/api/client';
import type { AuthUser } from '@/lib/session';

export const DEMO_NAME = 'Administración demo';
export const DEMO_EMAIL = 'demo@orden-neiva.example';
export const RESERVED_TEXT = 'Texto reservado en la versión de demostración.';
export const day = 86_400_000;

export type DemoAccount = AuthUser & { account_revision: string; welcome_email_status?: string; welcome_email_detail?: string };
export interface DemoCase extends ConsolidatedCaseSummary {
  workflow_revision: string;
  public_response?: string;
  internal_notes?: string;
  resolution_note?: string;
  resolved_by?: string;
  registrations: { id: string; number: string; institution: string; issued_on: string; evidence_reference: string; reason: string; status: string; created_at: string }[];
  workflow_events: { id: string; event_type: string; actor_id: string; actor_name: string; created_at: string; note: string; evidence_reference?: string }[];
}
export interface DemoCitizen {
  id: string; name: string; handle: string; neighborhood: string; zone: string; total_reports: number;
  phone: string | null; has_phone?: boolean; followers_count: number; following_count: number;
  account_created_at: string; user_type: string; bot_probability: number; channel: string;
  sentiment_tendency: string; notes: string; contact_origin: string; origin_observation: string; has_source_data: boolean;
}

type CapturedRow = { id: string; post_id: string; time: string | null; author: string; likes_count: number | null };
type SnapshotPost = MonitoredPostSummary & { capture_date: string | null; capture_status: 'available' | 'missing' | 'unreadable' };
type ReportPoint = TerritorialReport['items'][number] & { source_comment_id: string; comment_date: string | null };
type UnlocatedRow = TerritorialReport['unlocated'][number] & Pick<ReportPoint, 'source' | 'priority' | 'status' | 'source_comment_id' | 'comment_date'>;
type SnapshotMap = { items: ReportPoint[]; unlocated: UnlocatedRow[]; summary: TerritorialReport['summary'] };
export type ReactionReview = { mapping: Record<string, string>; reason: string; revision: string };
export type DemoAuditRow = { id: string; actor_name: string; action: string; target_id: string | null; details: Record<string, string>; created_at: string };
type DemoWebhook = { id: string; status: string; attempts: number; error: string | null; received_at: string; processed_at?: string | null };
type SnapshotReaction = {
  post_id: string; title: string; source_url: string | null; published_at: string | null; total: number | null;
  by_type: Record<string, number>; type_coverage: string; captured_identities_count: number;
  support_interpreted: number; criticism_interpreted: number; unclassified: number | null; review: ReactionReview;
};
type Snapshot = {
  overview: AnalyticsOverview;
  posts: SnapshotPost[];
  captured: CapturedRow[];
  term_days: Record<string, Record<string, number>>;
  opinion_rows: ConversationComment[];
  opinion_posts: ConversationOverview['posts'];
  cases: DemoCase[];
  citizens: DemoCitizen[];
  accounts: DemoAccount[];
  map: SnapshotMap;
  reactions: SnapshotReaction[];
  sources: PublicationSource[];
  news_sources: NewsSource[];
  news: RegionalNews[];
  news_model: string;
  model: string;
  models: OpinionModelSettings['options'];
  audit: DemoAuditRow[];
  webhooks: DemoWebhook[];
};

type DemoData = Snapshot & {
  postById: Map<string, { post: SnapshotPost; comments: ConversationComment[] }>;
  commentLikes: Map<string, number | null>;
  commentById: Map<string, ConversationComment>;
  allComments: ConversationComment[];
};

export let data: DemoData;
let onLoad: Promise<void> | undefined;

export function loadDemoSnapshot() {
  return onLoad ??= fetch('/demo/snapshot.json.gz').then(async response => {
    if (!response.ok || !response.body) throw new Error('No se pudo cargar el corte de datos de la demo.');
    const decoded = response.body.pipeThrough(new DecompressionStream('gzip'));
    const snapshot: Snapshot = await new Response(decoded).json();
    const postById = new Map<string, { post: SnapshotPost; comments: ConversationComment[] }>();
    const opinionById = new Map(snapshot.opinion_rows.map(row => [row.id, row]));
    const commentLikes = new Map<string, number | null>();
    for (const post of snapshot.posts) postById.set(post.id, { post, comments: [] });
    for (const captured of snapshot.captured) {
      const source = postById.get(captured.post_id);
      if (!source) continue;
      commentLikes.set(captured.id, captured.likes_count);
      const opinion = opinionById.get(captured.id);
      source.comments.push(opinion ?? {
        id: captured.id, post_id: source.post.id, post_title: source.post.title,
        post_url: source.post.permalink_url, author: captured.author, content: RESERVED_TEXT, time: captured.time,
        parent: null, permalink_url: null, context_source: 'missing', stance: null,
        emotion: 'No determinada', target: 'Reservado', topic: 'Sin clasificar', narrative: 'other',
        explanation: RESERVED_TEXT, confidence: 0, needs_review: false, status: 'not_applicable',
      });
    }
    const allComments = [...postById.values()].flatMap(item => item.comments);
    data = { ...snapshot, postById, commentLikes, allComments, commentById: new Map(allComments.map(row => [row.id, row])) };
  }).catch((error: unknown) => {
    onLoad = undefined;
    throw error;
  });
}
