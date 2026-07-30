import { logger } from "../log.js";
import type { AvailabilityReport, SlackNotifier } from "../types.js";
import type { AppConfig } from "../config.js";
import { formatSlackMessage } from "../format.js";

export class WebhookSlackNotifier implements SlackNotifier {
  readonly name = "slack:webhook";
  constructor(private webhookUrl: string) {}

  async postReport(report: AvailabilityReport): Promise<void> {
    const payload = formatSlackMessage(report);
    const res = await fetch(this.webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(`Slack webhook failed: ${res.status} ${await res.text()}`);
    }
  }
}

export class BotSlackNotifier implements SlackNotifier {
  readonly name = "slack:bot";
  constructor(private token: string, private channel: string) {}

  async postReport(report: AvailabilityReport): Promise<void> {
    const payload = formatSlackMessage(report);
    const res = await fetch("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ channel: this.channel, ...payload }),
    });
    const body = (await res.json()) as { ok: boolean; error?: string };
    if (!res.ok || !body.ok) {
      throw new Error(`Slack bot postMessage failed: ${body.error ?? res.status}`);
    }
  }
}

export class MockSlackNotifier implements SlackNotifier {
  readonly name = "slack:mock";
  async postReport(report: AvailabilityReport): Promise<void> {
    logger.info("[slack:mock] report", formatSlackMessage(report));
  }
}

export function buildSlackNotifier(cfg: AppConfig): SlackNotifier {
  switch (cfg.slackProvider) {
    case "webhook":
      return new WebhookSlackNotifier(cfg.slackWebhookUrl);
    case "bot":
      return new BotSlackNotifier(cfg.slackBotToken, cfg.slackChannel);
    case "mock":
      return new MockSlackNotifier();
  }
}
