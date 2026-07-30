import { logger } from "../log.js";
import type { CalendlyProvider, TimeSlot } from "../types.js";
import type { AppConfig } from "../config.js";

const CALENDLY_API = "https://api.calendly.com";

interface CalendlyApiSlot {
  start_time: string;
  end_time: string;
  status: string;
}

function parseIsoTime(value: string): number {
  return new Date(value).getTime();
}

export async function getEventTypeId(
  token: string,
  userUri: string,
  eventSlug: string,
): Promise<string> {
  // Event-type lookup: GET /event_types?user=&slug=
  const url = `${CALENDLY_API}/event_types?user=${encodeURIComponent(
    userUri,
  )}&slug=${encodeURIComponent(eventSlug)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!res.ok) {
    throw new Error(
      `Calendly event_types lookup failed: ${res.status} ${await res.text()}`,
    );
  }
  const body = (await res.json()) as { collection?: { uri: string }[] };
  const uri = body.collection?.[0]?.uri;
  if (!uri) throw new Error(`Calendly event type not found for slug "${eventSlug}"`);
  return uri;
}

export class ApiCalendlyProvider implements CalendlyProvider {
  readonly name = "calendly:api";
  private eventTypeId: string | null = null;

  constructor(
    private token: string,
    private userUri: string,
    private eventSlug: string,
  ) {}

  private async ensureEventType(): Promise<string> {
    if (this.eventTypeId) return this.eventTypeId;
    this.eventTypeId = await getEventTypeId(
      this.token,
      this.userUri,
      this.eventSlug,
    );
    return this.eventTypeId;
  }

  async fetchSlots(windowStart: Date, windowEnd: Date): Promise<TimeSlot[]> {
    const eventTypeId = await this.ensureEventType();
    const url = new URL(`${CALENDLY_API}/event_type_available_times`);
    url.searchParams.set("event_type", eventTypeId);
    url.searchParams.set(
      "start_time",
      windowStart.toISOString().replace(/\.\d{3}Z$/, "Z"),
    );
    url.searchParams.set(
      "end_time",
      windowEnd.toISOString().replace(/\.\d{3}Z$/, "Z"),
    );

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${this.token}` },
    });
    if (!res.ok) {
      throw new Error(
        `Calendly available_times failed: ${res.status} ${await res.text()}`,
      );
    }
    const body = (await res.json()) as { collection?: CalendlyApiSlot[] };
    const slots: TimeSlot[] = (body.collection ?? [])
      .filter((s) => s.status === "available" || s.status === "unbooked")
      .map((s) => ({ start: s.start_time, end: s.end_time }))
      .sort((a, b) => parseIsoTime(a.start) - parseIsoTime(b.start));
    return slots;
  }
}

export class ScrapeCalendlyProvider implements CalendlyProvider {
  readonly name = "calendly:scrape";

  constructor(private eventUrl: string) {}

  /**
   * Calendly's public scheduling page embeds availability in a JSON payload
   * inside the initial HTML (the `__NEXT_DATA__` / inline `data` script). We
   * extract ISO timestamps from that payload as a best-effort fallback when no
   * API token is available. This is intentionally tolerant of markup drift.
   */
  async fetchSlots(windowStart: Date, windowEnd: Date): Promise<TimeSlot[]> {
    const res = await fetch(this.eventUrl, {
      headers: { "User-Agent": "calendly-checker/1.0 (+local)" },
    });
    if (!res.ok) {
      throw new Error(`Calendly scrape failed: ${res.status}`);
    }
    const html = await res.text();
    const startMs = windowStart.getTime();
    const endMs = windowEnd.getTime();
    const iso = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g;
    const found = new Set<string>();
    for (const m of html.matchAll(iso)) {
      const t = m[0];
      const ms = parseIsoTime(t);
      if (ms >= startMs && ms <= endMs) found.add(t);
    }
    const slots: TimeSlot[] = [...found].sort((a, b) => parseIsoTime(a) - parseIsoTime(b)).map(
      (start) => ({ start, end: new Date(parseIsoTime(start) + 30 * 60 * 1000).toISOString() }),
    );
    logger.warn(
      `calendly:scrape extracted ${slots.length} candidate slots from public page (best-effort).`,
    );
    return slots;
  }
}

export class MockCalendlyProvider implements CalendlyProvider {
  readonly name = "calendly:mock";

  async fetchSlots(windowStart: Date, windowEnd: Date): Promise<TimeSlot[]> {
    // Deterministic mock: a few slots spread across business days in the window.
    const startMs = windowStart.getTime();
    const span = windowEnd.getTime() - startMs;
    const slots: TimeSlot[] = [];
    const count = 3;
    for (let i = 1; i <= count; i++) {
      const at = new Date(startMs + Math.round((span * i) / (count + 1)));
      // Snap to 10:00 local on the chosen day for readability.
      at.setHours(10, 0, 0, 0);
      slots.push({
        start: at.toISOString(),
        end: new Date(at.getTime() + 30 * 60 * 1000).toISOString(),
      });
    }
    logger.info(`calendly:mock returning ${slots.length} synthetic slots`);
    return slots;
  }
}

export function buildCalendlyProvider(cfg: AppConfig): CalendlyProvider {
  switch (cfg.calendlyProvider) {
    case "api":
      return new ApiCalendlyProvider(
        cfg.calendlyToken,
        cfg.calendlyUserUri,
        cfg.calendlyEventSlug,
      );
    case "scrape":
      return new ScrapeCalendlyProvider(cfg.calendlyEventUrl);
    case "mock":
      return new MockCalendlyProvider();
  }
}
