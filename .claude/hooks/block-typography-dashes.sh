#!/usr/bin/env bash
# AGENTS.md "Typography": never use en dashes or em dashes in code, documentation, or commit
# messages; test/docs-drift.test.js enforces it only later, at test time. This blocks the Edit or
# Write that would add one. The two characters are built from bytes so this file never contains them.
set -uo pipefail
[ -t 0 ] && exit 0
command -v jq >/dev/null 2>&1 || { echo "BLOCKED: this guard needs jq on PATH (fails closed)." >&2; exit 2; }
INPUT=$(cat); [ -z "$INPUT" ] && exit 0
printf '%s' "$INPUT" | jq -e . >/dev/null 2>&1 || { echo "BLOCKED: hook payload is not JSON (fails closed)." >&2; exit 2; }
fp=$(printf '%s' "$INPUT" | jq -r '.tool_input.file_path // empty'); [ -z "$fp" ] && exit 0
# Same skip list as test/docs-drift.test.js (local-only or generated places).
case "$fp" in
  */.git/*|*/node_modules/*|*/dist/*|*/coverage/*|*/.remember/*|*/.superpowers/*|*/.idea/*|*/super-linter-output/*|*/package-lock.json) exit 0 ;;
esac
content=$(printf '%s' "$INPUT" | jq -r '[.tool_input.content, .tool_input.new_string, (.tool_input.edits[]?.new_string)] | map(select(. != null)) | join("\n")')
[ -z "$content" ] && exit 0
EN=$(printf '\342\200\223'); EM=$(printf '\342\200\224')
if printf '%s' "$content" | LC_ALL=C grep -q -e "$EN" -e "$EM"; then
  echo "BLOCKED: the new content contains an en dash or em dash. AGENTS.md (Typography): use only the standard hyphen (-). Rewrite the text and retry." >&2
  exit 2
fi
exit 0
