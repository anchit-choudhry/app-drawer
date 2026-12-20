#!/usr/bin/env bash
# PostToolUse reminder (never blocks). AGENTS.md Layout: .gemini/ holds stubs that mirror the
# .claude/ skills, agents and rules; docs edits must keep test/docs-drift.test.js green.
set -uo pipefail
[ -t 0 ] && exit 0
command -v jq >/dev/null 2>&1 || exit 0
INPUT=$(cat); [ -z "$INPUT" ] && exit 0
fp=$(printf '%s' "$INPUT" | jq -r '.tool_input.file_path // empty' 2>/dev/null); [ -z "$fp" ] && exit 0
note=""
if [[ "$fp" =~ /\.claude/(skills|agents|rules)/ ]]; then
  note="REMINDER: $fp has a mirror under .gemini/ (AGENTS.md, Layout). Update the matching .gemini/ stub, then run: npm test --workspace=express-static-serve -- test/docs-drift.test.js"
elif [[ "$fp" =~ /\.gemini/(skills|agents|rules)/ ]]; then
  note="REMINDER: $fp mirrors a file under .claude/ (AGENTS.md, Layout). Keep both in step, then run: npm test --workspace=express-static-serve -- test/docs-drift.test.js"
else
  case "$(basename -- "$fp")" in
    AGENTS.md|CLAUDE.md|GEMINI.md|README.md)
      note="REMINDER: $(basename -- "$fp") is checked by test/docs-drift.test.js (typography, line length, README tables). Run: npm test --workspace=express-static-serve -- test/docs-drift.test.js" ;;
  esac
fi
[ -z "$note" ] && exit 0
jq -n --arg n "$note" '{hookSpecificOutput: {hookEventName: "PostToolUse", additionalContext: $n}}'
exit 0
