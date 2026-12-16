#!/bin/sh
echo "$@" >> "$FAKE_GH_LOG"
if [ "${FAKE_GH_EXIT:-0}" != "0" ]; then
  echo "fake gh failure" >&2
  exit "$FAKE_GH_EXIT"
fi
echo "https://github.com/test-owner/$3"
