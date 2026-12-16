#!/usr/bin/env bash
# Checks the host is ready for `docker compose up`. Reads .env without sourcing it.
set -euo pipefail
cd "$(dirname "$0")/.."
fail() { echo "preflight FAIL: $*" >&2; exit 1; }
[ -f .env ] || fail ".env missing; run: cp .env.example .env and fill it in"
get() { grep -m1 "^$1=" .env | cut -d= -f2- | sed -e "s/^['\"]//" -e "s/['\"]$//" || true; }
for k in HOST_UID HOST_GID HOST_HOME; do
  [ -n "$(get "$k")" ] || fail "$k is not set in .env"
done
home=$(get HOST_HOME)
[ -d "$home/.claude" ] || fail "$home/.claude is not a directory; run claude once on the host to log in"
[ -d "$home/.codex" ] || fail "$home/.codex is not a directory; run codex once on the host to log in"
[ -f "$home/.claude.json" ] || fail "$home/.claude.json is missing or not a regular file; run claude once on the host to log in"
mkdir -p data
echo "preflight OK"
