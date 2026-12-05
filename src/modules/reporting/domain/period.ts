export const PERIODS = ["day", "week", "month"] as const;
export type Period = (typeof PERIODS)[number];

/**
 * The first day of the period a date falls in, which also sorts the periods: the day itself, the
 * Monday of its week (weeks run Monday to Sunday) or the first of its month.
 */
export function periodStart(isoDate: string, period: Period): string {
  if (period === "day") return isoDate;
  if (period === "month") return `${isoDate.slice(0, 7)}-01`;
  const date = new Date(`${isoDate}T00:00:00Z`);
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - daysSinceMonday);
  return date.toISOString().slice(0, 10);
}
