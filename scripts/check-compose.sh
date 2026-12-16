#!/usr/bin/env bash
# Static check: compose renders hardened from .env.example plus placeholders.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
cp .env.example "$tmp"
# Later lines win: placeholders for every required var that .env.example leaves blank.
printf 'AUTH_PASSWORD_HASH=x\nSESSION_SECRET=%s\nTWINGATE_NETWORK=x\nTWINGATE_ACCESS_TOKEN=x\nTWINGATE_REFRESH_TOKEN=x\n' "$(printf 'a%.0s' {1..32})" >> "$tmp"
out=$(docker compose --env-file "$tmp" config)
bad() { echo "FAIL: $1" >&2; exit 1; }
for pat in '^\s*ports:' 'published:' 'network_mode: host' 'privileged: true' 'pid: host'; do
  ! grep -Eq "$pat" <<<"$out" || bad "found $pat"
done
svc=$(sed -n '/^  agenthub:/,/^  twingate:/p' <<<"$out")
grep -q '^    user:' <<<"$svc" || bad "agenthub has no user"
grep -q '^    init: true' <<<"$svc" || bad "init not true"
grep -A3 '^    cap_drop:' <<<"$svc" | grep -q 'ALL' || bad "cap_drop ALL missing"
grep -q 'no-new-privileges:true' <<<"$svc" || bad "no-new-privileges missing"
for m in /home/agenthub/.claude /home/agenthub/.claude.json /home/agenthub/.codex; do
  # JSON, not text: the YAML layout of a rendered mount differs between compose versions.
  vol=$(docker compose --env-file "$tmp" config --format json | jq -c --arg t "$m" '.services.agenthub.volumes[] | select(.target == $t)')
  [ "$(jq -r '.bind.create_host_path' <<<"$vol")" = false ] || bad "mount $m lacks create_host_path: false (rendered: ${vol:-none})"
done
env_block=$(sed -n '/^    environment:/,/^    [a-z_]*:/p' <<<"$svc")
! grep -q TWINGATE_ACCESS_TOKEN <<<"$env_block" || bad "Twingate token in agenthub environment"
echo "compose OK"
