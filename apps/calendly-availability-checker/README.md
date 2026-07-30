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

The board has decided the integration methods and provided real secret values,
which have been verified end-to-end against live Calendly/Slack/Telegram
(2026-07-30):

1. **Calendly access method** — resolved: **API (Personal Access Token)**.
   `PROVIDER=api`, `CALENDLY_TOKEN`, `CALENDLY_USER_URI` — verified against the
   real `demo-with-mellow` event (`event_types` lookup +
   `event_type_available_times`, 21 real slots returned).
2. **Slack delivery method** — resolved: **bot token + channel**.
   `SLACK_PROVIDER=bot`, `SLACK_BOT_TOKEN`, `SLACK_CHANNEL` — verified with a
   real `chat.postMessage` call.
3. **Telegram** — bot token + chat IDs — resolved and verified with a real
   `sendMessage` call.
4. **Runtime target** — see note below: OS-level cron is not available in
   this execution sandbox (no `crontab` write permission for the app's
   process user), so the default is a **Paperclip routine** instead of a
   plain crontab entry. `deploy/install-cron.sh` / `deploy/crontab.example`
   are kept for any environment where OS cron *is* available.

Real secrets live only in `apps/calendly-availability-checker/.env` on the
execution host (gitignored, never committed).

### Bugs found & fixed while verifying with real credentials

1. **CLI flag parsing off-by-one** (`src/index.ts`) — `--slack-provider=` and
   `--telegram-provider=` sliced one character short, leaving a leading `=` in
   the parsed value (e.g. `--slack-provider=bot` → `"=bot"`), which then
   failed provider validation. Fixed the slice offsets.
2. **Missing `end_time` in Calendly's real response** (`src/providers/calendly.ts`)
   — `event_type_available_times` only returns `start_time` + `status`, not
   `end_time` as originally assumed. This crashed report formatting
   (`Invalid time value`). Fixed by fetching the event type's `duration`
   (minutes) once and deriving `end = start + duration`.
3. **Calendly rejects a `start_time` that isn't strictly in the future**
   (`src/providers/calendly.ts`) — sending "now" as `start_time` intermittently
   400s once the request reaches Calendly a few hundred ms later. Fixed by
   nudging only the outgoing API parameter forward (never the report's window
   boundaries or the weekend-rule computation).

All three are covered by tests (`tests/calendly-api-provider.test.ts`,
existing `tests/checker.test.ts`).

## Runtime target — Paperclip routine (not OS cron)

The execution sandbox's app user cannot write to `/var/spool/cron/crontabs`
(the `crontab` binary here isn't installed setgid), so OS-level cron is not
usable as-is on this host. Instead, an hourly **Paperclip routine** assigned
to the CTO agent fires on a `0 * * * *` schedule trigger; each fire creates an
execution issue that the agent picks up in its normal heartbeat flow and runs
the check from this same checked-out workspace (`.env` already in place).
This keeps the run cadence and audit trail inside Paperclip instead of
depending on host-level cron access. If a future deployment target *does*
have proper cron access, `deploy/install-cron.sh` remains the drop-in option.

