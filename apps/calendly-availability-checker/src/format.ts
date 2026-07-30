import type { AvailabilityReport, TimeSlot } from "./types.js";

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return d.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, "Z");
}

function slotLines(slots: TimeSlot[]): string {
  return slots
    .map((s, i) => `  ${i + 1}. \`${fmtTime(s.start)}\` → \`${fmtTime(s.end)}\``)
    .join("\n");
}

/** Slack chat.postMessage / incoming-webhook payload. */
export function formatSlackMessage(
  report: AvailabilityReport,
): { text: string; blocks?: unknown[] } {
  const header =
    report.hasAvailability
      ? `:white_check_mark: Calendly availability: ${report.slots.length} slot(s) in next 24h`
      : ":rotating_light: Calendly availability: NO free business-day slots in next 24h";
  const body = report.hasAvailability
    ? `\nWindow \`${fmtTime(report.windowStart)}\` → \`${fmtTime(
        report.windowEnd,
      )}\` (source: ${report.source}):\n${slotLines(report.slots)}`
    : `\nWindow \`${fmtTime(report.windowStart)}\` → \`${fmtTime(
        report.windowEnd,
      )}\` had NO business-day availability. Weekend hours are excluded.`;
  return {
    text: `${header}${body}`,
    blocks: [
      { type: "section", text: { type: "mrkdwn", text: `${header}${body}` } },
    ],
  };
}

export function formatTelegramMessage(report: AvailabilityReport): string {
  const header =
    report.hasAvailability
      ? `✅ Calendly: ${report.slots.length} slot(s) available in next 24h`
      : `🚨 Calendly: NO free business-day slots in next 24h`;
  const body = report.hasAvailability
    ? `\nWindow ${fmtTime(report.windowStart)} → ${fmtTime(
        report.windowEnd,
      )} (source: ${report.source}):\n${slotLines(report.slots)}`
    : `\nWindow ${fmtTime(report.windowStart)} → ${fmtTime(
        report.windowEnd,
      )} — no business-day availability (weekends excluded).`;
  return `${header}${body}`;
}
