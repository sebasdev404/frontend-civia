import type { EmotionCounts } from './emotions';

export interface DateRange { date_from: string; date_to: string }
export type ComparisonUnit = 'month'|'week'|'day';
export interface ComparisonRow extends DateRange { key:string;label:string;comments:number;support:number;criticism:number;mixed:number;neutral:number;review:number;emoji_only?:number;symbols_only?:number }
export interface ComparisonData { unit:ComparisonUnit;periods:ComparisonRow[];unknown_dates:number;basis:string }
export interface TemporalBucket { date: string; comments: number; support: number; criticism: number; mixed: number; neutral: number; review: number; emoji_only?:number; symbols_only?:number; topics: Record<string,number>; emotions?: EmotionCounts }
export interface TemporalData { daily: TemporalBucket[]; weekly: TemporalBucket[]; unknown_dates?: number }
export const EMPTY_RANGE: DateRange = { date_from: '', date_to: '' };
export function periodParams(range: DateRange) { return new URLSearchParams(Object.entries(range).filter(([,value])=>!!value)); }
export function monthRange(month: string): DateRange {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return EMPTY_RANGE;
  const first = `${month}-01`;
  const last = new Date(first + 'T12:00:00Z');
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return { date_from: first, date_to: `${month}-${last.getUTCDate()}` };
}
export function endOfWeek(day: string) {
  const value = new Date(day + 'T12:00:00Z');
  value.setUTCDate(value.getUTCDate() + 6);
  return value.getUTCFullYear() > 9999 ? '9999-12-31' : value.toISOString().slice(0, 10);
}
