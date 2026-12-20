#!/usr/bin/env bash
# AGENTS.md "Scratch files": keep them inside the repo in git-ignored .tmp-* directories (root or
# packages/express-static-serve/test/) and remove them when done. Files left in /tmp could not be
# deleted later because block-rm-outside-repo.sh refuses rm outside the repo (/tmp/pl.bak,
# /tmp/probe.out, 2026-10). Blocks writing to /tmp, /private/tmp or /var/folders (Edit, Write and
# Bash redirects, tee, cp/mv into them, mktemp without .tmp-).
set -uo pipefail
[ -t 0 ] && exit 0
command -v jq >/dev/null 2>&1 || { echo "BLOCKED: this guard needs jq on PATH (fails closed)." >&2; exit 2; }
INPUT=$(cat); [ -z "$INPUT" ] && exit 0
printf '%s' "$INPUT" | jq -e . >/dev/null 2>&1 || { echo "BLOCKED: hook payload is not JSON (fails closed)." >&2; exit 2; }
MSG="BLOCKED: scratch files belong inside the repo in a git-ignored .tmp-* directory (for example .tmp-scratch/ at the root), not in /tmp: rm outside the repo is blocked, so they cannot be cleaned up. Remove them when done (AGENTS.md, Scratch files)."
TMPRE='(/private)?/(tmp|var/folders)/'
fp=$(printf '%s' "$INPUT" | jq -r '.tool_input.file_path // empty')
if [ -n "$fp" ] && printf '%s' "$fp" | grep -Eq "^${TMPRE}"; then echo "$MSG" >&2; exit 2; fi
cmd=$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty'); [ -z "$cmd" ] && exit 0
# Redirect into a temp dir (but not /dev/null), tee, cp/mv/install whose last argument is a temp path.
if printf '%s' "$cmd" | grep -Eq "(>>?|tee([[:space:]]+-a)?)[[:space:]]*${TMPRE}"; then echo "$MSG" >&2; exit 2; fi
if printf '%s' "$cmd" | grep -Eq "(^|[;&|(\`]|\\$\()[[:space:]]*(cp|mv|install|ln)[[:space:]][^;&|]*[[:space:]]${TMPRE}[^[:space:];&|]*[[:space:]]*($|[;&|])"; then echo "$MSG" >&2; exit 2; fi
if printf '%s' "$cmd" | grep -Eq '(^|[;&|(`]|\$\()[[:space:]]*mktemp' && ! printf '%s' "$cmd" | grep -q '\.tmp-'; then echo "$MSG" >&2; exit 2; fi
exit 0
