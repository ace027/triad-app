#!/usr/bin/env bash
# Fake claude CLI. Invoked as: fake-claude.sh ... -- <task>  The run's env is allowlisted,
# so the mode travels in the task: "<mode>" or "<mode>:<arg>".
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
task="${@: -1}"
mode="${task%%:*}"
arg="${task#*:}"
case "$task" in "[Approval"*) mode=chat; arg="";; esac
case "$mode" in
  chat)
    # Orchestrator turn. The env is allowlisted, so options travel in the task:
    # "chat:<argv-out file>|<mcp tool>|<tool args json>" (all optional). Auto-continue tasks run as plain "chat".
    [ "$arg" = "$task" ] && arg=""
    IFS='|' read -r out tool json <<< "$arg"
    # tool "sleep" keeps the turn open for <json> seconds
    if [ "$tool" = sleep ]; then sleep "$json"; tool=""; fi
    resume=""; cfg=""
    argv=("$@")
    for ((i = 0; i < ${#argv[@]}; i++)); do
      case "${argv[i]}" in
        --resume) resume="${argv[i+1]}" ;;
        --mcp-config) cfg="${argv[i+1]}" ;;
      esac
    done
    if [ -n "$out" ]; then
      printf '%s\n' "$@" > "$out"
      echo "MODE:$(stat -c %a "$cfg")" >> "$out"
    fi
    if [ "$resume" = "stale" ]; then
      echo '{"type":"result","subtype":"error_during_execution","is_error":true,"result":"No conversation found with session ID: stale","session_id":"stale"}'
      exit 1
    fi
    sid="${resume:-sess-1}"
    echo "{\"type\":\"system\",\"subtype\":\"init\",\"session_id\":\"$sid\",\"cwd\":\"/work\",\"model\":\"m\",\"tools\":[]}"
    esc() { local v="${1//\\/\\\\}"; v="${v//\"/\\\"}"; printf '%s' "${v//$'\n'/ }"; }
    name="Read"; input="{}"; res="ok"
    if [ -n "$tool" ] && [ -n "$cfg" ]; then
      url="$(sed -n 's/.*"url":"\([^"]*\)".*/\1/p' "$cfg")"
      auth="$(sed -n 's/.*"Authorization":"\([^"]*\)".*/\1/p' "$cfg")"
      post() { curl -s -X POST "$url" -H "Authorization: $auth" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d "$1"; }
      post '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"fake","version":"0"}}}' > /dev/null
      res="$(post "$(printf '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"%s","arguments":%s}}' "$tool" "$json")")"
      name="mcp__agenthub__$tool"; input="$json"
    fi
    echo "{\"type\":\"assistant\",\"message\":{\"content\":[{\"type\":\"text\",\"text\":\"reply to: $(esc "$task")\"},{\"type\":\"tool_use\",\"id\":\"tu_1\",\"name\":\"$name\",\"input\":$input}]}}"
    echo "{\"type\":\"user\",\"message\":{\"content\":[{\"type\":\"tool_result\",\"tool_use_id\":\"tu_1\",\"content\":\"$(esc "$res")\"}]}}"
    echo "{\"type\":\"result\",\"subtype\":\"success\",\"is_error\":false,\"result\":\"done\",\"session_id\":\"$sid\"}"
    ;;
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
