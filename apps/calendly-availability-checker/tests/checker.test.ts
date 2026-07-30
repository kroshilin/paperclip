import { describe, expect, it } from "vitest";
import { runCheck } from "../src/checker.js";
import { loadConfig } from "../src/config.js";
import type { CalendlyProvider, TimeSlot } from "../src/types.js";

function providerReturning(slots: TimeSlot[]): CalendlyProvider {
  return {
    name: "test:fake",
    async fetchSlots() {
      return slots;
    },
  };
}

function cfg() {
  // dry-run forces all providers to "mock", so no env vars are required.
  return loadConfig({ dryRun: true });
}

describe("runCheck — business-day slot filtering", () => {
  it("counts only business-day slots toward hasAvailability", async () => {
    // Wednesday 09:00 window → Wed 09:00 + Thu 09:00 + Sat 10:00.
    // Sat slot should be excluded from the availability decision but listed.
    const now = new Date("2026-07-29T09:00:00Z"); // Wednesday
    const slots: TimeSlot[] = [
      { start: "2026-07-29T10:00:00Z", end: "2026-07-29T10:30:00Z" }, // Wed
      { start: "2026-07-30T11:00:00Z", end: "2026-07-30T11:30:00Z" }, // Thu
      { start: "2026-08-01T10:00:00Z", end: "2026-08-01T10:30:00Z" }, // Sat (weekend)
    ];
    const report = await runCheck(cfg(), providerReturning(slots), now);
    expect(report.hasAvailability).toBe(true);
    expect(report.slots).toHaveLength(3); // includes weekend slot for visibility
  });

  it("reports no availability when only weekend slots exist", async () => {
    // Saturday 09:00 run; window re-anchors to Tue 09:00. All returned slots
    // fall on Saturday/Sunday → hasAvailability false, alert should fire.
    const now = new Date("2026-08-01T09:00:00Z"); // Saturday
    const slots: TimeSlot[] = [
      { start: "2026-08-01T14:00:00Z", end: "2026-08-01T14:30:00Z" }, // Sat
      { start: "2026-08-02T14:00:00Z", end: "2026-08-02T14:30:00Z" }, // Sun
    ];
    const report = await runCheck(cfg(), providerReturning(slots), now);
    expect(report.hasAvailability).toBe(false);
    expect(report.slots).toHaveLength(2);
  });
});
