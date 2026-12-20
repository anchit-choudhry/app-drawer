#!/usr/bin/env bash
# AGENTS.md test gotchas: the Node test runner treats every .js file directly under test/ as a
# test, so only helpers.js and *.test.js may live there (fixtures go in subfolders); and a test
# that starts the server must use startServer from test/helpers.js, never a fixed port.
set -uo pipefail
[ -t 0 ] && exit 0
command -v jq >/dev/null 2>&1 || { echo "BLOCKED: this guard needs jq on PATH (fails closed)." >&2; exit 2; }
INPUT=$(cat); [ -z "$INPUT" ] && exit 0
printf '%s' "$INPUT" | jq -e . >/dev/null 2>&1 || { echo "BLOCKED: hook payload is not JSON (fails closed)." >&2; exit 2; }
fp=$(printf '%s' "$INPUT" | jq -r '.tool_input.file_path // empty'); [ -z "$fp" ] && exit 0
[[ "$fp" =~ /packages/[^/]+/test/[^/]+\.js$ ]] || exit 0
base=$(basename -- "$fp")
if [[ "$base" != *.test.js && "$base" != "helpers.js" ]]; then
  echo "BLOCKED: $base would be run as a test. Only helpers.js and *.test.js may sit directly in test/ (AGENTS.md, test gotchas); put fixtures or scripts in a subfolder such as test/fixtures/." >&2
  exit 2
fi
content=$(printf '%s' "$INPUT" | jq -r '[.tool_input.content, .tool_input.new_string, (.tool_input.edits[]?.new_string)] | map(select(. != null)) | join("\n")')
if printf '%s' "$content" | grep -Eq '\.listen\([[:space:]]*[1-9][0-9]*'; then
  echo "BLOCKED: fixed port in a test. Start the server through startServer in test/helpers.js (free port, cleaned environment); use listen(0) if you must listen directly (AGENTS.md, test gotchas)." >&2
  exit 2
fi
exit 0
