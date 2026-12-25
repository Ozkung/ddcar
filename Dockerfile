# ── Stage 1: install deps ──────────────────────────────────────────────────────
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci

# ── Dev target: hot reload ────────────────────────────────────────────────────
# Used by docker-compose.dev.yml only (build.target: dev). The source tree is
# bind-mounted over /app at run time, so this stage installs dependencies and
# nothing else; node_modules and .next live in container volumes so the host
# copies never collide with the Linux ones. Not reached by a plain
# `docker build`, which still ends at the runner stage below.
FROM deps AS dev
WORKDIR /app
RUN apk add --no-cache openssl
ENV NODE_ENV=development
ENV NEXT_TELEMETRY_DISABLED=1
# Docker Desktop bind mounts do not deliver inotify events reliably from a
# Windows host; polling makes webpack notice edits every time.
ENV WATCHPACK_POLLING=true
# Outside /app: the bind mount in docker-compose.dev.yml hides everything the
# image put under /app, so the entrypoint has to live elsewhere.
COPY scripts/entrypoint.dev.sh /usr/local/bin/entrypoint.dev.sh
RUN sed -i 's/\r$//' /usr/local/bin/entrypoint.dev.sh && chmod +x /usr/local/bin/entrypoint.dev.sh
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENTRYPOINT ["/usr/local/bin/entrypoint.dev.sh"]
CMD ["npx", "next", "dev", "--webpack", "-H", "0.0.0.0", "-p", "3000"]

# ── Stage 2: build ────────────────────────────────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app
# Install OpenSSL so prisma generate targets the same runtime as the runner stage
RUN apk add --no-cache openssl
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ── Stage 3: production runner ────────────────────────────────────────────────
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Install OpenSSL for Prisma engine binaries (required on alpine)
RUN apk add --no-cache openssl

# Non-root user
RUN addgroup --system --gid 1001 nodejs && \
    adduser  --system --uid 1001 nextjs

# next.config.mjs sets output: 'standalone', which emits a server bundled with
# only the modules it actually traced. Ship that instead of the build-time
# node_modules, which carried every devDependency into the runtime image.
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Migrations run at container start, and the Prisma CLI is not part of the
# traced bundle (@prisma/client is, so the query engine comes along on its own).
# Copy the whole @prisma scope rather than just engines: the CLI pulls in
# @prisma/debug, engines-version, fetch-engine and get-platform at runtime, and
# omitting them fails with MODULE_NOT_FOUND before the first migration runs.
COPY --from=builder /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/prisma ./node_modules/prisma
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/@prisma ./node_modules/@prisma

# Entrypoint script
COPY scripts/entrypoint.sh ./entrypoint.sh
RUN sed -i 's/\r$//' ./entrypoint.sh && chmod +x ./entrypoint.sh

# Uploads directory (overridden by Docker volume at runtime)
RUN mkdir -p /uploads && chown nextjs:nodejs /uploads

USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

ENTRYPOINT ["./entrypoint.sh"]
CMD ["node", "server.js"]
