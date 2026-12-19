import { formatDistanceToNow, format, parseISO } from "date-fns";

export const relative = (ms: number) => formatDistanceToNow(ms, { addSuffix: true });

/** "Mar 3 – Mar 5" from inclusive ISO dates. */
export function dateRange(start: string, end: string) {
  const s = parseISO(start);
  const e = parseISO(end);
  return start === end ? format(s, "MMM d") : `${format(s, "MMM d")} – ${format(e, "MMM d")}`;
}

/** Today's date as YYYY-MM-DD in the user's local time zone (for date inputs). */
export function localToday(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return format(d, "yyyy-MM-dd");
}
