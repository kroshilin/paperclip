import type {
  CalendlyProviderKind,
  SlackNotifierKind,
  TelegramNotifierKind,
} from "./types.js";

export interface AppConfig {
  calendlyProvider: CalendlyProviderKind;
  calendlyToken: string;
  calendlyUserUri: string;
  calendlyEventSlug: string;
  calendlyEventUrl: string;
  windowHours: number;
  slackProvider: SlackNotifierKind;
  slackWebhookUrl: string;
  slackBotToken: string;
  slackChannel: string;
  telegramProvider: TelegramNotifierKind;
  telegramBotToken: string;
  telegramChatIds: string[];
  dryRun: boolean;
  daemon: boolean;
  scheduleCron: string;
  timezone: string;
}

export class ConfigError extends Error {}

const CALENDLY_REQUIRED: Record<CalendlyProviderKind, string[]> = {
  api: ["CALENDLY_TOKEN", "CALENDLY_USER_URI"],
  scrape: ["CALENDLY_EVENT_URL"],
  mock: [],
};

const SLACK_REQUIRED: Record<SlackNotifierKind, string[]> = {
  webhook: ["SLACK_WEBHOOK_URL"],
  bot: ["SLACK_BOT_TOKEN", "SLACK_CHANNEL"],
  mock: [],
};

const TELEGRAM_REQUIRED: Record<TelegramNotifierKind, string[]> = {
  bot: ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_IDS"],
  mock: [],
};

function required(env: NodeJS.ProcessEnv, key: string): string {
  const v = env[key]?.trim();
  if (!v) {
    throw new ConfigError(`Missing required environment variable: ${key}`);
  }
  return v;
}

const CALENDLY_KINDS = ["api", "scrape", "mock"] as const;
const SLACK_KINDS = ["webhook", "bot", "mock"] as const;
const TELEGRAM_KINDS = ["bot", "mock"] as const;

function asKind<T extends string>(
  raw: string | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  const value = (raw ?? fallback).toLowerCase() as T;
  if (!allowed.includes(value)) {
    throw new ConfigError(
      `Invalid provider "${raw ?? ""}". Allowed: ${allowed.join(", ")}`,
    );
  }
  return value;
}

export interface LoadArgs {
  dryRun?: boolean;
  daemon?: boolean;
  provider?: string;
  slackProvider?: string;
  telegramProvider?: string;
}

export function loadConfig(args: LoadArgs): AppConfig {
  const env = process.env;

  const dryRun = args.dryRun ?? env.DRY_RUN === "1";
  const daemon = args.daemon ?? env.DAEMON === "1";

  const calendlyProvider = dryRun
    ? "mock"
    : asKind(args.provider ?? env.PROVIDER, CALENDLY_KINDS, "api");
  const slackProvider = dryRun
    ? "mock"
    : asKind(args.slackProvider ?? env.SLACK_PROVIDER, SLACK_KINDS, "webhook");
  const telegramProvider = dryRun
    ? "mock"
    : asKind(
        args.telegramProvider ?? env.TELEGRAM_PROVIDER,
        TELEGRAM_KINDS,
        "bot",
      );

  for (const key of CALENDLY_REQUIRED[calendlyProvider]) required(env, key);
  for (const key of SLACK_REQUIRED[slackProvider]) required(env, key);
  for (const key of TELEGRAM_REQUIRED[telegramProvider]) required(env, key);

  const windowHours = Number.parseInt(env.WINDOW_HOURS ?? "24", 10);
  if (!Number.isFinite(windowHours) || windowHours <= 0) {
    throw new ConfigError(`WINDOW_HOURS must be a positive number`);
  }

  return {
    calendlyProvider,
    calendlyToken: env.CALENDLY_TOKEN?.trim() ?? "",
    calendlyUserUri: env.CALENDLY_USER_URI?.trim() ?? "",
    calendlyEventSlug: env.CALENDLY_EVENT_SLUG?.trim() ?? "demo-with-mellow",
    calendlyEventUrl:
      env.CALENDLY_EVENT_URL?.trim() ??
      "https://calendly.com/d/dz2z-g2v-zmj/demo-with-mellow",
    windowHours,
    slackProvider,
    slackWebhookUrl: env.SLACK_WEBHOOK_URL?.trim() ?? "",
    slackBotToken: env.SLACK_BOT_TOKEN?.trim() ?? "",
    slackChannel: env.SLACK_CHANNEL?.trim() ?? "",
    telegramProvider,
    telegramBotToken: env.TELEGRAM_BOT_TOKEN?.trim() ?? "",
    telegramChatIds: (env.TELEGRAM_CHAT_IDS ?? "")
      .split(",")
      .map((s: string) => s.trim())
      .filter((s: string) => s.length > 0),
    dryRun,
    daemon,
    scheduleCron: env.SCHEDULE_CRON ?? "0 * * * *",
    timezone: env.TZ ?? "UTC",
  };
}
