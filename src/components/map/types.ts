export interface MapIncident {
  id: string;
  lat: number;
  lng: number;
  title: string;
  description: string;
  category: string;
  priority: 'Alta' | 'Media' | 'Baja' | 'Sin determinar';
  sentiment: string;
  source: string;
  neighborhood: string;
  zone: string;
  status: string;
  reportsCount: number;
  dateTime: string;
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

