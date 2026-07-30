import { loadConfig } from "./config.js";
import { buildCalendlyProvider } from "./providers/calendly.js";
import { buildSlackNotifier } from "./providers/slack.js";
import { buildTelegramNotifier } from "./providers/telegram.js";
import { runCheck } from "./checker.js";
import { createRunner } from "./scheduler.js";
import { logger } from "./log.js";

function parseArgs(argv: string[]): {
  dryRun?: boolean;
  daemon?: boolean;
  provider?: string;
  slackProvider?: string;
  telegramProvider?: string;
} {
  const out: ReturnType<typeof parseArgs> = {};
  for (const arg of argv.slice(2)) {
    if (arg === "--dry-run") out.dryRun = true;
    else if (arg === "--daemon") out.daemon = true;
    else if (arg.startsWith("--provider=")) out.provider = arg.slice(11);
    else if (arg.startsWith("--slack-provider=")) out.slackProvider = arg.slice(16);
    else if (arg.startsWith("--telegram-provider="))
      out.telegramProvider = arg.slice(19);
    else if (arg === "-h" || arg === "--help") {
      // eslint-disable-next-line no-console
      console.log(USAGE);
      process.exit(0);
    }
  }
  return out;
}

const USAGE = `calendly-availability-checker
Usage:
  node dist/index.js                  run one check and exit
  node dist/index.js --daemon         run hourly loop
  node dist/index.js --dry-run        local mode (mock providers, no real alerts)
  node dist/index.js --provider=mock --slack-provider=mock --telegram-provider=mock
Flags:
  --dry-run               force all providers to mock (no real alerts)
  --daemon                keep running on an hourly schedule
  --provider=<api|scrape|mock>
  --slack-provider=<webhook|bot|mock>
  --telegram-provider=<bot|mock>
Config is env-driven; see .env.example and README.md.`;

async function executeOnce(): Promise<void> {
  const args = parseArgs(process.argv);
  const cfg = loadConfig(args);
  logger.info(
    `starting check — dryRun=${cfg.dryRun} calendly=${cfg.calendlyProvider} slack=${cfg.slackProvider} telegram=${cfg.telegramProvider} windowHours=${cfg.windowHours}`,
  );

  const calendly = buildCalendlyProvider(cfg);
  const slack = buildSlackNotifier(cfg);
  const telegram = buildTelegramNotifier(cfg);

  const report = await runCheck(cfg, calendly);

  await slack.postReport(report).catch((err) =>
    logger.error("slack post failed", err),
  );

  if (!report.hasAvailability) {
    await telegram.postAlert(report).catch((err) =>
      logger.error("telegram alert failed", err),
    );
  }

  logger.info(`done — hasAvailability=${report.hasAvailability}`);
}

async function runDaemon(): Promise<void> {
  const args = parseArgs(process.argv);
  const cfg = loadConfig(args);
  logger.info(`daemon mode — schedule="${cfg.scheduleCron}" tz=${cfg.timezone}`);

  const calendly = buildCalendlyProvider(cfg);
  const slack = buildSlackNotifier(cfg);
  const telegram = buildTelegramNotifier(cfg);

  const runner = createRunner(cfg.scheduleCron);
  runner.start(async () => {
    logger.info("tick: running scheduled check");
    const report = await runCheck(cfg, calendly).catch((err) => {
      logger.error("check failed", err);
      return null;
    });
    if (!report) return;
    await slack.postReport(report).catch((err) =>
      logger.error("slack post failed", err),
    );
    if (!report.hasAvailability) {
      await telegram.postAlert(report).catch((err) =>
        logger.error("telegram alert failed", err),
      );
    }
  });

  const shutdown = () => {
    logger.info("shutting down daemon");
    runner.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

async function main(): Promise<void> {
  const daemon = process.argv.includes("--daemon") || process.env.DAEMON === "1";
  if (daemon) {
    await runDaemon();
  } else {
    await executeOnce();
  }
}

main().catch((err) => {
  logger.error("fatal", err);
  process.exit(1);
});
