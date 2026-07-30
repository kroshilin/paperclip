# calendly-availability-checker

A tiny, self-contained service that checks **Calendly availability hourly** and
posts a report to **Slack**. When there are **no free business-day slots** in
the lookahead window, it also fires an **alert to Telegram**.

Built for the Mellow demo event: `https://calendly.com/d/dz2z-g2v-zmj/demo-with-mellow`.

## What it does

Every run:

1. Computes a lookahead window of `WINDOW_HOURS` (default 24) starting at "now".
2. Applies the **weekend rule** — Saturdays/Sundays are not counted; if the
   trailing edge (or the whole window) lands on a weekend, the end is pushed
   forward to Monday so business days are covered.
3. Fetches available slots from Calendly (API, public-page scrape, or mock).
4. Filters slots to **business days** for the availability decision; weekend
   slots are still surfaced in the report for visibility.
5. Posts a report to Slack: a list of available slots, or a no-availability
   message.
6. On **no business-day availability**, additionally alerts the configured
   Telegram contacts.

All integrations are **pluggable / config-driven** and fail gracefully — a
failed Slack or Telegram delivery is logged but never crashes the run, and a
failed Calendly fetch surfaces as an error in the log without firing an alert.

## Quick start (local / dry-run)

No credentials needed — dry-run forces every provider to `mock`:

```bash
cd apps/calendly-availability-checker
cp .env.example .env      # optional; dry-run ignores it
pnpm install              # or npm install
pnpm dev:dry-run          # runs one check with mock providers, prints the report
```

Run a single real check (configure `.env` first):

```bash
pnpm dev                  # one check against configured providers (tsx, no build)
```

Run the hourly loop:

```bash
pnpm daemon               # hourly loop; SIGINT/SIGTERM to stop
```

## Environment variables

See [`.env.example`](.env.example) for the full list. Highlights:

| Var | Default | Notes |
| --- | --- | --- |
| `DRY_RUN` | `0` | `1` forces all providers to `mock` (no real alerts). |
| `DAEMON` | `0` | `1` runs the hourly loop instead of a single check. |
| `WINDOW_HOURS` | `24` | Lookahead window length. |
| `SCHEDULE_CRON` | `0 * * * *` | Hourly, top of each hour (UTC). |
| `PROVIDER` | `api` | Calendly provider: `api` / `scrape` / `mock`. |
| `CALENDLY_TOKEN` | — | Calendly Personal Access Token (api only). |
| `CALENDLY_USER_URI` | — | `https://api.calendly.com/users/<id>` (api only). |
| `SLACK_PROVIDER` | `bot` | `webhook` / `bot` / `mock`. |
| `SLACK_WEBHOOK_URL` | — | Incoming webhook URL (webhook only). |
| `SLACK_BOT_TOKEN` | — | `xoxb-…` token (bot only). |
| `SLACK_CHANNEL` | `#availability` | Channel (bot only). |
| `TELEGRAM_PROVIDER` | `bot` | `bot` / `mock`. |
| `TELEGRAM_BOT_TOKEN` | — | Telegram bot token (bot only). |
| `TELEGRAM_CHAT_IDS` | — | Comma-separated chat ids (bot only). |

Flags override env for ad-hoc runs: `--dry-run`, `--daemon`,
`--provider=mock`, `--slack-provider=mock`, `--telegram-provider=mock`.

## Calendly access

The app supports two real access methods:

- **`api` (preferred):** uses a Calendly Personal Access Token. It looks up the
  event type via `/event_types?user=&slug=` then lists available times via
  `/event_type_available_times`. Requires `CALENDLY_TOKEN` and
  `CALENDLY_USER_URI`.
- **`scrape` (best-effort fallback):** fetches the public scheduling page and
  extracts ISO timestamps from the embedded payload. It is tolerant of markup
  drift and should only be used when no API token is available. Requires
  `CALENDLY_EVENT_URL`.

`mock` synthesises a few slots so the pipeline can be exercised end-to-end
without credentials.

## Deployment

### Default: local cron on this server

Per the project decision (no external git remote / CI needed — this runs
locally on the same server that hosts the rest of the stack), the default
runtime is a **plain cron job on this box**, not GitHub Actions:

```bash
cd apps/calendly-availability-checker
pnpm install
cp .env.example .env        # fill in real credentials (see below)
bash deploy/install-cron.sh # installs/updates the hourly crontab entry
```

`deploy/install-cron.sh` is idempotent (safe to re-run) and installs:

```
0 * * * * apps/calendly-availability-checker/deploy/run.sh >> /var/log/calendly-checker.log 2>&1
```

`deploy/run.sh` loads `.env` and runs one check (`pnpm dev`). See
[deploy/crontab.example](deploy/crontab.example) to install the line by hand
instead. Until `.env` has real credentials, hourly runs fail fast with a clear
`Missing required environment variable` log line — no crash, no false alerts.

Check it's running: `tail -f /var/log/calendly-checker.log` and
`crontab -l`.

### Alternatives (not the default)

- **GitHub Actions** — [deploy/github-actions.yml](deploy/github-actions.yml)
  is kept for reference if this ever needs to run off-server (e.g. secrets
  stored as repo secrets instead of a local `.env`). Not used by default.
- **Container** — for a long-running process instead of cron, use the
  Dockerfile:

  ```bash
  cd apps/calendly-availability-checker
  docker build -f deploy/Dockerfile -t calendly-checker .
  docker run --rm --env-file .env calendly-checker            # one check
  docker run --rm --env-file .env -e DAEMON=1 calendly-checker # hourly loop
  ```

## Weekend rule — reference

`Date#getDay()`: Sunday = 0, Saturday = 6. Window computation (`src/window.ts`):

1. `start = now` (ms-floored).
2. `end = start + WINDOW_HOURS`.
3. If `end` is on a weekend → `end` = next business day (Monday) at the same
   wall-clock time.
4. If **both** `start` and `end` are on a weekend (the entire window sits in a
   weekend, e.g. a Saturday-morning run), re-anchor `end` to
   `(next business day after start) + WINDOW_HOURS`, then re-apply step 3.

`start` is never moved — only the trailing edge expands forward, matching the
"expand the window forward to Monday" requirement. The availability decision
then ignores any slot whose start falls on a weekend.

## Tests

```bash
pnpm install
pnpm test
```

Vitest covers the weekend/window logic and the checker's business-day slot
filtering.

## Config decisions (MEL-115) — resolved

The board has decided the integration methods; only the actual secret values
are still outstanding (fill them into `.env` on this server, do not commit
them):

1. **Calendly access method** — resolved: **API (Personal Access Token)**.
   Set `PROVIDER=api`, `CALENDLY_TOKEN`, `CALENDLY_USER_URI`.
2. **Slack delivery method** — resolved: **bot token + channel**.
   Set `SLACK_PROVIDER=bot`, `SLACK_BOT_TOKEN`, `SLACK_CHANNEL`.
3. **Telegram** — bot token + the list of chat IDs to alert. Set
   `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_IDS`.
4. **Runtime target** — resolved: local cron on this server (see
   [Deployment](#deployment) above; no external git push or CI required).

Still needed: the actual secret values for (1)–(3) above, placed directly in
`apps/calendly-availability-checker/.env` on this server.
