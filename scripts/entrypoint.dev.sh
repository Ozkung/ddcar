#!/bin/sh
set -e

# The schema is bind-mounted and node_modules is a container volume, so the
# client has to be (re)generated here, not at image build time: a schema edit
# on the host followed by a restart is enough to pick it up.
echo "▶ Generating Prisma client..."
npx prisma generate

echo "▶ Applying database migrations..."
npx prisma migrate deploy

echo "▶ Starting Next.js dev server (hot reload)..."
exec "$@"
