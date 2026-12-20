#!/usr/bin/env bash
# AGENTS.md (PM2 section): "Reload from the ecosystem file, never by app name with --update-env,
# which hands the shell environment to the workers." Blocks any pm2 command using --update-env.
set -uo pipefail
[ -t 0 ] && exit 0
command -v jq >/dev/null 2>&1 || { echo "BLOCKED: this guard needs jq on PATH (fails closed)." >&2; exit 2; }
INPUT=$(cat); [ -z "$INPUT" ] && exit 0
printf '%s' "$INPUT" | jq -e . >/dev/null 2>&1 || { echo "BLOCKED: hook payload is not JSON (fails closed)." >&2; exit 2; }
cmd=$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty'); [ -z "$cmd" ] && exit 0
pattern='(^|[;&|(`]|\$\()[[:space:]]*((env|sudo|command|exec|nohup|npx)[[:space:]]+|[A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*[[:space:]]+)*([^[:space:];&|()`]*/)?pm2[[:space:]][^;&|]*--update-env'
if printf '%s' "$cmd" | grep -Eq "$pattern"; then
  echo "BLOCKED: pm2 --update-env hands the shell environment to the workers (AGENTS.md, PM2 section). Reload from the ecosystem file instead: pm2 reload packages/express-static-serve/ecosystem.config.js" >&2
  exit 2
fi
exit 0
