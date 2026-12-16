#!/usr/bin/env bash
# Fake claude CLI. Invoked as: fake-claude.sh ... -- <task>  The run's env is allowlisted,
# so the mode travels in the task: "<mode>" or "<mode>:<arg>".
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
task="${@: -1}"
mode="${task%%:*}"
arg="${task#*:}"
case "$mode" in
  ok)
    while IFS= read -r line || [ -n "$line" ]; do
      printf '%s\n' "$line"
      sleep 0.05
    done < "$dir/claude-stream.jsonl"
    ;;
  error)
    echo '{"type":"system","subtype":"init","session_id":"sess-e","cwd":"/work","model":"m","tools":[]}'
    echo '{"type":"result","subtype":"error_during_execution","is_error":true,"result":"boom","session_id":"sess-e"}'
    exit 1
    ;;
  hang)
    echo '{"type":"system","subtype":"init","session_id":"sess-h","cwd":"/work","model":"m","tools":[]}'
    trap '' TERM
    sleep 60
    ;;
  stderr)
    echo "something went wrong" >&2
    exit 2
    ;;
  env)
    env > "$arg"
    ;;
  write)
    # creates the file $arg in cwd, then prints the ok stream
    echo "written by fake claude" > "$arg"
    while IFS= read -r line || [ -n "$line" ]; do
      printf '%s\n' "$line"
    done < "$dir/claude-stream.jsonl"
    ;;
  sleep)
    echo '{"type":"system","subtype":"init","session_id":"sess-s","cwd":"/work","model":"m","tools":[]}'
    sleep "$arg"
    echo '{"type":"result","subtype":"success","is_error":false,"result":"slept","session_id":"sess-s"}'
    ;;
  pwd)
    pwd > "$arg"
    ;;
esac
