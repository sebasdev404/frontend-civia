export const mapPriorities = {
  'Crítica': { label: 'Prioridad crítica', color: '#be185d', badge: 'badge-alta' },
  Alta: { label: 'Prioridad alta', color: '#ef4444', badge: 'badge-alta' },
  Media: { label: 'Prioridad media', color: '#f59e0b', badge: 'badge-media' },
  Baja: { label: 'Prioridad baja', color: '#10b981', badge: 'badge-baja' },
  'Sin determinar': { label: 'Sin prioridad registrada', color: '#64748b', badge: 'badge-tag' },
} as const;

export type MapPriority = keyof typeof mapPriorities;

export interface MapIncident {
  id: string;
  lat: number;
  lng: number;
  title: string;
  description: string;
  category: string;
  priority: MapPriority;
  sentiment: string;
  source: string;
  neighborhood: string;
  zone: string;
  status: string;
  reportsCount: number;
  dateTime: string;
  comment_date?: string | null;
  isNew?: boolean;
  case_id?: string | null;
  source_url?: string | null;
  evidence_text?: string;
  location_precision?: string;
  location_note?: string;
  municipality?: string;
  municipality_explicit?: boolean;
  decision_support?: string[];
}

type MapReportPoint = Omit<MapIncident, 'dateTime' | 'reportsCount' | 'priority' | 'status' | 'isNew'> & {
  date_time: string | null;
  reports_count?: number;
  priority: string | null;
  status: string | null;
};

export interface TerritorialReport {
  items: MapReportPoint[];
  summary: {
    comments_in_period: number;
    located_comments: number;
    unlocated_comments: number;
    unknown_dates: number;
    exact_coordinates_verified: number;
    without_case: number;
  };
  unlocated: {
    id: string;
    title: string;
    description: string;
    date_time: string | null;
    source_url: string | null;
    reason: string;
    category: string;
    case_id: string | null;
  }[];
  unlocated_total: number;
}

