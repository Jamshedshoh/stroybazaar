# The delivery service's own image: delivery-api and the drivers' website, nothing else of StroyBazaar.
# Build from the repository root: docker build -f deploy/stroybor/Dockerfile -t stroybor:latest .
FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

ENV NEXT_TELEMETRY_DISABLED=1 TURBO_TELEMETRY_DISABLED=1 CI=1
RUN corepack enable

WORKDIR /repo
COPY . .

# "..." takes in the packages of this repository the two apps are made from. "." is the root, for turbo.
RUN pnpm install --frozen-lockfile --filter . --filter "@stroybazaar/delivery-api..." --filter "@stroybazaar/delivery-app..."
RUN pnpm --filter @stroybazaar/db db:generate
RUN pnpm turbo run build --ui=stream --filter=@stroybazaar/delivery-api --filter=@stroybazaar/delivery-app

ENV NODE_ENV=production
