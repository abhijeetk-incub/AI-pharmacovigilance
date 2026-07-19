# Web dashboard image (Next.js 14). Build context = repo root:
#   docker build -f apps/web/Dockerfile --build-arg NEXT_PUBLIC_API_BASE_URL=http://orchestrator:7900 .
FROM node:20-bookworm-slim AS build

RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --no-frozen-lockfile

# NEXT_PUBLIC_* must be present at build time (baked into the client bundle).
ARG NEXT_PUBLIC_API_BASE_URL=http://localhost:7900
ENV NEXT_PUBLIC_API_BASE_URL=${NEXT_PUBLIC_API_BASE_URL}
RUN pnpm --filter @pv/web build

ENV NODE_ENV=production
EXPOSE 3000
CMD ["pnpm", "--filter", "@pv/web", "start"]
