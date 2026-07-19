# Orchestrator image. Includes @pv/shared and all six MCP server packages
# (they run in-process by default; the same image serves the queue worker).
# Build context = repo root:  docker build -f apps/orchestrator/Dockerfile .
FROM node:20-bookworm-slim

RUN corepack enable
WORKDIR /app

# Copy the whole workspace (pnpm resolves workspace deps). A committed
# pnpm-lock.yaml enables --frozen-lockfile for reproducible builds.
COPY . .
RUN pnpm install --no-frozen-lockfile

ENV NODE_ENV=production
EXPOSE 7900

# Default: HTTP server (health + API + A2A). Override CMD to run the queue worker:
#   command: ["pnpm","--filter","@pv/orchestrator","worker"]
CMD ["pnpm", "--filter", "@pv/orchestrator", "start"]
