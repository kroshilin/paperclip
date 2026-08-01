/**
 * Availability-check window + weekend rule.
 *
 * The check looks `windowHours` ahead from "now". Saturdays and Sundays are
 * not counted: if "now" itself is a weekend, the window start is anchored to
 * the next business day (Monday) before adding `windowHours`, and whenever
 * the trailing edge of the resulting window lands on a weekend, the end is
 * likewise pushed forward to the next business day. This keeps the whole
 * window on business days so business-day slots are always in scope.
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
 * 1. anchor = now (ms-floored)
 * 2. start  = anchor, pushed forward to the next business day (Monday, same
 *    local time) if anchor itself falls on a weekend.
 * 3. end    = start + windowHours
 * 4. If end falls on a weekend, push end forward to Monday (same local time).
 *
 * Anchoring `start` to the next business day guarantees a weekend run (Sat or
 * Sun) never forms a window that sits entirely on the weekend — which would
 * otherwise cause the check to report "no slots" purely because it happened
 * to run on a weekend. The trailing-edge rule still applies on top of that,
 * so a Friday-evening run still reaches into Monday when needed.
 */
export function computeWindow(
  now: Date,
  windowHours: number,
): { start: Date; end: Date } {
  const anchor = new Date(now);
  anchor.setMilliseconds(0);

  const start = isWeekend(anchor) ? nextBusinessDayAt(anchor) : anchor;

  const ms = windowHours * 60 * 60 * 1000;
  let end = new Date(start.getTime() + ms);

  if (isWeekend(end)) end = nextBusinessDayAt(end);

  return { start, end };
}
