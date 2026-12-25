#!/bin/sh
set -e

# The Prisma CLI is invoked by path: the standalone runtime image has no
# node_modules/.bin, only the packages copied in by the Dockerfile.
echo "▶ Applying database migrations..."
node node_modules/prisma/build/index.js migrate deploy

echo "▶ Starting Next.js..."
exec "$@"
