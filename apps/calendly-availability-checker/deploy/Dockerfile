# Minimal container for the Calendly availability checker.
# Runs one check via tsx. Set DAEMON=1 for the hourly loop.
FROM node:20-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

RUN corepack enable

# Install deps first (better layer caching).
COPY package.json pnpm-lock.yaml* ./
RUN pnpm install --prod=false --ignore-scripts

# Copy app source.
COPY tsconfig.json vitest.config.ts ./
COPY src ./src
COPY tests ./tests

# Default: one check. Override with `-e DAEMON=1` for the loop, or
# `-e DRY_RUN=1` for local testing with mock providers.
ENTRYPOINT ["npx", "tsx", "src/index.ts"]
