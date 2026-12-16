#!/usr/bin/env bash
# Static check: compose renders from .env.example, publishes no ports, runs as host UID, mounts CLI logins.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
cp .env.example "$tmp"
# Placeholders for the secrets that .env.example leaves blank.
printf 'TWINGATE_NETWORK=x\nTWINGATE_ACCESS_TOKEN=x\nTWINGATE_REFRESH_TOKEN=x\n' >> "$tmp"
# env_file in the compose file points at .env; render needs it to exist.
created=0
if [ ! -f .env ]; then cp .env.example .env; created=1; fi
trap 'rm -f "$tmp"; [ "$created" = 1 ] && rm -f .env' EXIT
out=$(docker compose --env-file "$tmp" config)
if grep -Eq '^\s*ports:|published:' <<<"$out"; then echo "FAIL: ports published" >&2; exit 1; fi
svc=$(sed -n '/^  agenthub:/,/^  twingate:/p' <<<"$out")
grep -q '^    user:' <<<"$svc" || { echo "FAIL: agenthub has no user" >&2; exit 1; }
for m in /home/agenthub/.claude /home/agenthub/.claude.json /home/agenthub/.codex; do
  grep -q "target: $m\$" <<<"$svc" || { echo "FAIL: missing mount $m" >&2; exit 1; }
done
echo "compose OK"
