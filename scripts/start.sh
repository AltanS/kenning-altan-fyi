#!/bin/sh
set -e

# Not through pnpm: before it runs a script, pnpm may ask the npm registry something. On 2026-12-26 that took two
# minutes on a slow line. A start must not wait for a server that is not ours.
echo "[start] Running schema migrations..."
node --import tsx node_modules/drizzle-kit/bin.cjs migrate

echo "[start] Running data migrations..."
node --import tsx ./cli/index.ts data-migration run

# `exec`, so that the server is the first process of the container and gets the SIGTERM of a deploy itself
# (server.ts, "Graceful shutdown").
#
# THE HEAP CAP goes together with `memory` in bay.toml. V8 takes what it is given, and the container needs room
# beside the old space: young generation, code, buffers and the esbuild service of tsx.
echo "[start] Starting server..."
export NODE_ENV=production NODE_OPTIONS="$NODE_OPTIONS --max-old-space-size=384"
exec node --import tsx ./server.ts
