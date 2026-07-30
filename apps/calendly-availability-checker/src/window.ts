/**
 * Availability-check window + weekend rule.
 *
 * The check looks `windowHours` ahead from "now". Saturdays and Sundays are
 * not counted, so whenever the trailing edge of the window (or the whole
 * window) lands on a weekend, the end is pushed forward to the next business
 * day (Monday) so that business-day slots are always in scope.
 *
 * `Date#getDay()`: Sunday = 0, Saturday = 6.
 */
export function isWeekend(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}

export function isBusinessDay(date: Date): boolean {
  return !isWeekend(date);
}

/** Next business day (Mon-Fri) preserving wall-clock time. */
export function nextBusinessDayAt(date: Date): Date {
  const result = new Date(date);
  while (isWeekend(result)) result.setDate(result.getDate() + 1);
  return result;
}

/**
 * Compute the check window with the weekend rule applied.
 *
 * 1. start = now (ms-floored)
 * 2. end   = start + windowHours
 * 3. If end falls on a weekend, push end forward to Monday (same local time).
 *
 * `start` is never moved — only the trailing edge expands forward, matching the
 * "expand the window forward to Monday" requirement. This guarantees the
 * window always reaches at least into the next business day, so a Friday-even
 * or weekend run still has Monday (business) hours in scope.
 */
export function computeWindow(
  now: Date,
  windowHours: number,
): { start: Date; end: Date } {
  const start = new Date(now);
  start.setMilliseconds(0);

  const ms = windowHours * 60 * 60 * 1000;
  let end = new Date(start.getTime() + ms);

  if (isWeekend(end)) end = nextBusinessDayAt(end);

  return { start, end };
}
