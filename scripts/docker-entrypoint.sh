#!/bin/sh
set -eu

# Optional inline schema sync toggle for single-container PaaS deployments.
# In Docker Compose, the dedicated `migrate` one-shot service syncs the minimal
# Prisma schema once (`npx prisma db push --skip-generate`) before `app` starts
# so fresh self-hosted PostgreSQL instances work out of the box.
if [ "${ARBOR_RUN_MIGRATIONS:-false}" = "true" ]; then
  echo "[arbor:entrypoint] Reconciling Prisma database schema..."
  npx prisma db push --skip-generate
fi

exec "$@"
