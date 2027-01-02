# One image for every server app (the APIs and the 4 Next.js sites); compose picks the command.
FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

ENV NEXT_TELEMETRY_DISABLED=1 TURBO_TELEMETRY_DISABLED=1 CI=1
RUN corepack enable

WORKDIR /repo
COPY . .

RUN pnpm install --frozen-lockfile
RUN pnpm db:generate
# The Expo apps ship through EAS, not this image.
RUN pnpm turbo run build --ui=stream \
  --filter="./apps/*" \
  --filter="!@stroybazaar/mobile-app" \
  --filter="!@stroybazaar/supplier-mobile" \
  --filter="!@stroybazaar/driver-mobile"

ENV NODE_ENV=production
