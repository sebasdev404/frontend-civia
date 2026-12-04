import type { MapIncident } from '@/components/map/types';
import type { TemporalBucket, TemporalData } from '@/lib/periods';

const fields = ['priority', 'category', 'zone', 'neighborhood', 'source', 'status'] as const;
export type MapFilterField = typeof fields[number];
export type MapFilters = Record<MapFilterField, string>;
export const EMPTY_MAP_FILTERS: MapFilters = {
  priority: 'all', category: 'all', zone: 'all', neighborhood: 'all', source: 'all', status: 'all',
};

export function mapFilterResults(points: MapIncident[], filters: MapFilters) {
  const facets = Object.fromEntries(fields.map(field => [field, new Map<string, number>()])) as Record<MapFilterField, Map<string, number>>;
  const visible: MapIncident[] = [];
  for (const point of points) {
    const mismatches = fields.filter(field => filters[field] !== 'all' && point[field] !== filters[field]);
    if (!mismatches.length) visible.push(point);
    // Each count shows how many points would match when choosing that option.
    for (const field of fields) {
      const values = facets[field];
      const key = point[field];
      const matchesOtherFilters = !mismatches.length || (mismatches.length === 1 && mismatches[0] === field);
      values.set(key, (values.get(key) ?? 0) + Number(matchesOtherFilters));
    }
  }
  return { visible, facets };
}

export function mapTimeline(points: MapIncident[]): TemporalData {
  const daily = new Map<string, TemporalBucket>();
  const weekly = new Map<string, TemporalBucket>();
  for (const point of points) {
    const day = point.comment_date;
    if (!day) continue;
    const date = new Date(`${day}T12:00:00Z`);
    if (!Number.isFinite(date.getTime())) continue;
    date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
    const monday = date.toISOString().slice(0, 10);
    for (const [key, groups] of [[day, daily], [monday, weekly]] as const) {
      const row = groups.get(key) ?? {
        date: key, comments: 0, support: 0, criticism: 0, mixed: 0, neutral: 0, review: 0, topics: Object.create(null),
      };
      row.comments += 1;
      row.topics[point.category] = (row.topics[point.category] ?? 0) + 1;
      groups.set(key, row);
    }
  }
  const sorted = (groups: Map<string, TemporalBucket>) => [...groups.values()].sort((a, b) => a.date.localeCompare(b.date));
  return { daily: sorted(daily), weekly: sorted(weekly), unknown_dates: points.length - [...daily.values()].reduce((sum, row) => sum + row.comments, 0) };
}
