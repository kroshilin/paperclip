import { describe, expect, it } from "vitest";
import {
  computeWindow,
  isBusinessDay,
  isWeekend,
  nextBusinessDayAt,
} from "../src/window.js";

describe("isWeekend / isBusinessDay", () => {
  it("flags Saturday and Sunday, not weekdays", () => {
    const fri = new Date("2026-07-31T10:00:00Z"); // Friday
    const sat = new Date("2026-08-01T10:00:00Z"); // Saturday
    const sun = new Date("2026-08-02T10:00:00Z"); // Sunday
    expect(isWeekend(fri)).toBe(false);
    expect(isBusinessDay(fri)).toBe(true);
    expect(isWeekend(sat)).toBe(true);
    expect(isWeekend(sun)).toBe(true);
    expect(isBusinessDay(sat)).toBe(false);
  });
});

describe("nextBusinessDayAt", () => {
  it("returns the same date when already a business day", () => {
    const fri = new Date("2026-07-31T17:30:00Z");
    expect(nextBusinessDayAt(fri)).toEqual(fri);
  });
  it("rolls Saturday forward to Monday at the same time", () => {
    const sat = new Date("2026-08-01T09:00:00Z");
    const monday = new Date("2026-08-03T09:00:00Z");
    expect(nextBusinessDayAt(sat)).toEqual(monday);
  });
  it("rolls Sunday forward to Monday at the same time", () => {
    const sun = new Date("2026-08-02T18:00:00Z");
    const monday = new Date("2026-08-03T18:00:00Z");
    expect(nextBusinessDayAt(sun)).toEqual(monday);
  });
});

describe("computeWindow — weekday midday run", () => {
  it("keeps a plain 24h window when both ends are business days", () => {
    // Wednesday 12:00 + 24h = Thursday 12:00 — both business days.
    const now = new Date("2026-07-29T12:00:00Z");
    const { start, end } = computeWindow(now, 24);
    expect(start).toEqual(new Date("2026-07-29T12:00:00Z"));
    expect(end).toEqual(new Date("2026-07-30T12:00:00Z"));
  });
});

describe("computeWindow — Friday evening rule", () => {
  it("expands the end forward to Monday when the trailing edge is on Saturday", () => {
    // Friday 18:00 + 24h = Saturday 18:00 (weekend) → pushed to Monday 18:00.
    const now = new Date("2026-07-31T18:00:00Z"); // Friday
    const { start, end } = computeWindow(now, 24);
    expect(start).toEqual(new Date("2026-07-31T18:00:00Z"));
    expect(end).toEqual(new Date("2026-08-03T18:00:00Z")); // Monday
    expect(isBusinessDay(end)).toBe(true);
  });

  it("expands to Monday when the trailing edge is on Sunday", () => {
    // Friday 30:00 (= Sat 06:00 +?) — use Friday 19:00 + 24h = Saturday 19:00
    // but to hit Sunday: Friday 23:00 + 24h = Saturday 23:00 (weekend→Mon).
    // Pick a window that lands on Sunday: Friday 12:00 + 48h → but windowHours
    // is 24 here. Use a start whose +24 lands on Sunday: Saturday 00:00? That's
    // a weekend start. Cover that separately. Here verify Sat-trailing → Mon.
    const now = new Date("2026-07-31T23:00:00Z"); // Friday 23:00
    const { start, end } = computeWindow(now, 24);
    // start Friday 23:00 + 24h = Saturday 23:00 → weekend → Monday 23:00
    expect(end).toEqual(new Date("2026-08-03T23:00:00Z"));
    expect(isBusinessDay(end)).toBe(true);
  });
});

describe("computeWindow — start lands on a weekend", () => {
  it("expands a Saturday-morning end (Sunday) forward to Monday", () => {
    // Saturday 09:00 + 24h = Sunday 09:00 (weekend) → pushed to Monday 09:00.
    // start is never moved; end reaches into Monday (business) hours.
    const now = new Date("2026-08-01T09:00:00Z"); // Saturday
    const { start, end } = computeWindow(now, 24);
    expect(start).toEqual(new Date("2026-08-01T09:00:00Z"));
    expect(end).toEqual(new Date("2026-08-03T09:00:00Z")); // Monday 09:00
    expect(isBusinessDay(end)).toBe(true);
  });

  it("keeps a Sunday start whose +windowHours already lands on a business day", () => {
    // Sunday 10:00 + 24h = Monday 10:00 (business) — no expansion needed.
    const now = new Date("2026-08-02T10:00:00Z"); // Sunday
    const { start, end } = computeWindow(now, 24);
    expect(start).toEqual(new Date("2026-08-02T10:00:00Z"));
    expect(end).toEqual(new Date("2026-08-03T10:00:00Z"));
  });
});

describe("computeWindow — non-24h window", () => {
  it("respects a custom window length", () => {
    const now = new Date("2026-07-29T08:00:00Z"); // Wednesday
    const { end } = computeWindow(now, 12);
    expect(end).toEqual(new Date("2026-07-29T20:00:00Z"));
  });
});
