import type { AvailabilityReport, TimeSlot } from "./types.js";
import type { AppConfig } from "./config.js";
import { computeWindow, isBusinessDay } from "./window.js";
import type { CalendlyProvider } from "./types.js";
import { logger } from "./log.js";

/**
 * Run a single availability check.
 *
 * - Computes the lookahead window (weekend rule applied).
 * - Fetches slots from the Calendly provider.
 * - Weekend slots are excluded from the availability decision ("Saturdays and
 *   Sundays are not counted") but still surfaced in the report for visibility.
 */
export async function runCheck(
  cfg: AppConfig,
  provider: CalendlyProvider,
  now: Date = new Date(),
): Promise<AvailabilityReport> {
  const { start, end } = computeWindow(now, cfg.windowHours);
  logger.debug(`window ${start.toISOString()} → ${end.toISOString()}`);

  const rawSlots = await provider.fetchSlots(start, end);
  const businessSlots: TimeSlot[] = [];
  const weekendSlots: TimeSlot[] = [];
  for (const slot of rawSlots) {
    if (isBusinessDay(new Date(slot.start))) businessSlots.push(slot);
    else weekendSlots.push(slot);
  }

  const hasAvailability = businessSlots.length > 0;
  const report: AvailabilityReport = {
    checkedAt: now.toISOString(),
    windowStart: start.toISOString(),
    windowEnd: end.toISOString(),
    // List every found slot for visibility (business first, then weekend). The
    // availability decision above ignores weekend slots per the weekend rule.
    slots: [...businessSlots, ...weekendSlots],
    hasAvailability,
    source: provider.name,
  };

  logger.info(
    `check complete: ${rawSlots.length} raw (${businessSlots.length} business, ${weekendSlots.length} weekend) → hasAvailability=${hasAvailability}`,
  );
  return report;
}
