import { logger } from "./log.js";

/** Parse a simple 5-field cron expression into ms until next fire after `now`. */
export function msUntilNextCron(expr: string, now: Date = new Date()): number {
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5) {
    throw new Error(`Unsupported cron expr (need 5 fields): "${expr}"`);
  }
  // Default hourly "0 * * * *" — if it matches, short-circuit to next top-of-hour.
  if (expr.trim() === "0 * * * *") {
    const next = new Date(now);
    next.setMinutes(60, 0, 0); // next hour boundary
    return Math.max(1000, next.getTime() - now.getTime());
  }
  // For non-trivial expressions, fall back to a 1-hour cadence.
  logger.warn(
    `Unsupported cron "${expr}"; defaulting to hourly cadence. Use SCHEDULE_CRON="0 * * * *" only.`,
  );
  return 60 * 60 * 1000;
}

export interface ScheduleRunner {
  start(work: () => Promise<void>): void;
  stop(): void;
}

/**
 * Minimal daemon loop: sleeps until the next cron fire, runs `work`, repeats.
 * Keeps a small per-fire guard so a slow run can't overlap the next tick.
 */
export function createRunner(cron: string): ScheduleRunner {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  return {
    start(work) {
      const tick = async () => {
        if (stopped) return;
        try {
          await work();
        } catch (err) {
          logger.error("scheduled run failed", err);
        }
        if (stopped) return;
        const delay = msUntilNextCron(cron, new Date());
        timer = setTimeout(tick, delay);
      };
      // Fire immediately on start, then align to cron.
      void tick();
    },
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
  };
}
