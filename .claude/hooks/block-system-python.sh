#!/usr/bin/env bash
# Blocks a bare `python` / `python3` Bash command. The owner's standing rule: Python runs only
# through the shared venv (../../../tools/myenv/bin/python from this repo). Shell + jq only.
set -uo pipefail
[ -t 0 ] && exit 0
command -v jq >/dev/null 2>&1 || { echo "BLOCKED: this guard needs jq on PATH (fails closed)." >&2; exit 2; }
INPUT=$(cat); [ -z "$INPUT" ] && exit 0
printf '%s' "$INPUT" | jq -e . >/dev/null 2>&1 || { echo "BLOCKED: hook payload is not JSON (fails closed)." >&2; exit 2; }
cmd=$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty'); [ -z "$cmd" ] && exit 0
# The venv interpreter is allowed: replace it with a neutral token before matching.
stripped=$(printf '%s' "$cmd" | sed -E 's#[^[:space:];&|()`"]*myenv/bin/python[0-9.]*#VENVPY#g')
pattern='(^|[;&|(`]|\$\()[[:space:]]*((env|sudo|command|exec|nohup)[[:space:]]+|[A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*[[:space:]]+)*([^[:space:];&|()`]*/)?python[0-9.]*([[:space:]]|$|;|&|\|)'
if printf '%s' "$stripped" | grep -Eq "$pattern"; then
  echo "BLOCKED: bare python/python3 is banned. Use the shared venv: ../../../tools/myenv/bin/python (relative to this repo root)." >&2
  exit 2
fi
exit 0
