import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiCalendlyProvider } from "../src/providers/calendly.js";

/**
 * Regression tests for two real Calendly API quirks discovered while wiring
 * up real credentials (MEL-115):
 *
 * 1. `event_type_available_times` responses only include `start_time` (no
 *    `end_time`) — the provider must derive `end` from the event type's
 *    `duration` (minutes).
 * 2. Calendly rejects `start_time` values that are not strictly in the
 *    future ("start_time must be in the future") — the provider must send a
 *    start_time nudged forward from "now" rather than the raw window start,
 *    which can already be in the past by request time.
 */
describe("ApiCalendlyProvider — real Calendly response shape", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("derives slot end time from the event type duration, not a missing end_time field", async () => {
    fetchMock.mockImplementation(async (url: string | URL) => {
      const href = url.toString();
      if (href.includes("/event_types?")) {
        return {
          ok: true,
          json: async () => ({
            collection: [{ uri: "https://api.calendly.com/event_types/abc" }],
          }),
        };
      }
      if (href.includes("/event_type_available_times")) {
        return {
          ok: true,
          json: async () => ({
            collection: [
              { start_time: "2026-08-03T15:00:00Z", status: "available" },
            ],
          }),
        };
      }
      if (href === "https://api.calendly.com/event_types/abc") {
        return {
          ok: true,
          json: async () => ({ resource: { duration: 30 } }),
        };
      }
      throw new Error(`unexpected fetch: ${href}`);
    });

    const provider = new ApiCalendlyProvider(
      "token",
      "https://api.calendly.com/users/u1",
      "demo-with-mellow",
    );
    const slots = await provider.fetchSlots(
      new Date("2026-08-03T00:00:00Z"),
      new Date("2026-08-04T00:00:00Z"),
    );

    expect(slots).toEqual([
      { start: "2026-08-03T15:00:00Z", end: "2026-08-03T15:30:00.000Z" },
    ]);
  });

  it("sends a start_time strictly after now, not a possibly-past window start", async () => {
    let capturedStart = "";
    fetchMock.mockImplementation(async (url: string | URL) => {
      const href = url.toString();
      if (href.includes("/event_types?")) {
        return {
          ok: true,
          json: async () => ({
            collection: [{ uri: "https://api.calendly.com/event_types/abc" }],
          }),
        };
      }
      if (href.includes("/event_type_available_times")) {
        capturedStart = new URL(href).searchParams.get("start_time") ?? "";
        return { ok: true, json: async () => ({ collection: [] }) };
      }
      if (href === "https://api.calendly.com/event_types/abc") {
        return { ok: true, json: async () => ({ resource: { duration: 30 } }) };
      }
      throw new Error(`unexpected fetch: ${href}`);
    });

    const provider = new ApiCalendlyProvider(
      "token",
      "https://api.calendly.com/users/u1",
      "demo-with-mellow",
    );
    // A windowStart in the past (as would happen if computed slightly before
    // this call executes) must not be sent as-is.
    const pastWindowStart = new Date(Date.now() - 60_000);
    await provider.fetchSlots(pastWindowStart, new Date(Date.now() + 86_400_000));

    expect(new Date(capturedStart).getTime()).toBeGreaterThan(Date.now());
  });
});
