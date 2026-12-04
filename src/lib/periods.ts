export interface DateRange { date_from: string; date_to: string }
export type ComparisonUnit = 'month'|'week'|'day';
export interface ComparisonRow extends DateRange { key:string;label:string;comments:number;support:number;criticism:number;mixed:number;neutral:number;review:number }
export interface ComparisonData { unit:ComparisonUnit;periods:ComparisonRow[];unknown_dates:number;basis:string }
export interface TemporalBucket { date: string; comments: number; support: number; criticism: number; mixed: number; neutral: number; review: number; topics: Record<string,number> }
export interface TemporalData { daily: TemporalBucket[]; weekly: TemporalBucket[]; unknown_dates?: number }
export const EMPTY_RANGE: DateRange = { date_from: '', date_to: '' };
export function periodParams(range: DateRange) { return new URLSearchParams(Object.entries(range).filter(([,value])=>!!value)); }
export function monthRange(month: string): DateRange {
  if (!/^\d{4}-\d{2}$/.test(month)) return EMPTY_RANGE;
  const [year,number]=month.split('-').map(Number);
  return { date_from: `${month}-01`, date_to: `${month}-${new Date(Date.UTC(year,number,0)).getUTCDate()}` };
}
export function endOfWeek(day: string) { const value=new Date(day+'T12:00:00Z');value.setUTCDate(value.getUTCDate()+6);return value.toISOString().slice(0,10); }
