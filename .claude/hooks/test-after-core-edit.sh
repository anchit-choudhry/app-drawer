#!/usr/bin/env bash
# PostToolUse: after an edit to the server code, run the package test suite and feed a failure
# back to Claude (silent on success). warn-core-files.sh only prints "run npm test"; this runs it.
# HOOK_TEST_CMD overrides the command (used to test this hook without running 400+ tests).
set -uo pipefail
[ -t 0 ] && exit 0
command -v jq >/dev/null 2>&1 || exit 0
INPUT=$(cat); [ -z "$INPUT" ] && exit 0
fp=$(printf '%s' "$INPUT" | jq -r '.tool_input.file_path // empty' 2>/dev/null); [ -z "$fp" ] && exit 0
[[ "$fp" =~ /packages/express-static-serve/(server\.js|trust-proxy\.js|ecosystem\.config\.js|lib/[^/]+\.js|scripts/[^/]+\.js)$ ]] || exit 0
ROOT="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
cd "$ROOT" || exit 0
CMD="${HOOK_TEST_CMD:-npm test --workspace=express-static-serve}"
out=$(bash -c "$CMD" 2>&1); status=$?
[ "$status" -eq 0 ] && exit 0
tail_out=$(printf '%s\n' "$out" | tail -n 40)
jq -n --arg r "npm test FAILED after editing $fp (exit $status). Fix it before moving on. Last 40 lines:
$tail_out" '{decision: "block", reason: $r}'
exit 0
