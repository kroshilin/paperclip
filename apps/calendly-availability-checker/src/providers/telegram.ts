import { logger } from "../log.js";
import type { AvailabilityReport, TelegramNotifier } from "../types.js";
import type { AppConfig } from "../config.js";
import { formatTelegramMessage } from "../format.js";

const TELEGRAM_API = "https://api.telegram.org";

export class BotTelegramNotifier implements TelegramNotifier {
  readonly name = "telegram:bot";
  constructor(private token: string, private chatIds: string[]) {}

  async postAlert(report: AvailabilityReport): Promise<void> {
    const text = formatTelegramMessage(report);
    const errors: string[] = [];
    for (const chatId of this.chatIds) {
      const res = await fetch(`${TELEGRAM_API}/bot${this.token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: "Markdown",
        }),
      });
      const body = (await res.json()) as { ok: boolean; description?: string };
      if (!res.ok || !body.ok) {
        errors.push(`chat ${chatId}: ${body.description ?? res.status}`);
      }
    }
    if (errors.length) {
      throw new Error(`Telegram alert partial failure: ${errors.join("; ")}`);
    }
  }
}

export class MockTelegramNotifier implements TelegramNotifier {
  readonly name = "telegram:mock";
  async postAlert(report: AvailabilityReport): Promise<void> {
    logger.info("[telegram:mock] alert", formatTelegramMessage(report));
  }
}

export function buildTelegramNotifier(cfg: AppConfig): TelegramNotifier {
  switch (cfg.telegramProvider) {
    case "bot":
      return new BotTelegramNotifier(cfg.telegramBotToken, cfg.telegramChatIds);
    case "mock":
      return new MockTelegramNotifier();
  }
}
