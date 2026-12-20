#!/bin/bash
# PreToolUse hook (Bash | Write | Edit | NotebookEdit): never create files in /tmp.
# The user's standing rule: every script, staging dir and scratch file lives inside the repo
# (or the working directory), never in /tmp, /private/tmp or /var/folders.
# jq + shell only. Exit 2 + stderr message blocks. Reading FROM /tmp stays allowed.

input=$(cat)
tool=$(printf '%s' "$input" | jq -r '.tool_name // empty' 2>/dev/null)

MSG="BLOCKED: do not write files to /tmp (or /private/tmp, /var/folders, \$TMPDIR, mktemp). The user's standing rule: keep every script, staging dir and scratch file inside the repo, or in the working directory (e.g. GitHub/hook-staging/ or a repo-local scratch dir you delete afterwards). Re-run with a path inside the repo."

TMPPATH='(/private)?/tmp(/|[[:space:]]|$)|/var/folders/|/private/var/folders/'

case "$tool" in
  Write|Edit|NotebookEdit|MultiEdit)
    p=$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.notebook_path // empty' 2>/dev/null)
    if printf '%s' "$p" | grep -Eq "^($TMPPATH)"; then echo "$MSG" >&2; exit 2; fi
    exit 0 ;;
  Bash)
    cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null)
    [ -z "$cmd" ] && exit 0
    # mktemp always creates a file/dir in the temp area
    if printf '%s' "$cmd" | grep -Eq '(^|[;&|(`[:space:]])mktemp([[:space:]]|$)'; then echo "$MSG" >&2; exit 2; fi
    # redirects, tee, curl/wget output, dd of=, mkdir/touch targeting the temp area
    if printf '%s' "$cmd" | grep -Eq "(>>?[[:space:]]*|tee([[:space:]]+-a)?[[:space:]]+|-o[[:space:]]+|--output[[:space:]]+|-O[[:space:]]+|of=|(mkdir|touch)([[:space:]]+-[A-Za-z]+)*[[:space:]]+)[\"']?($TMPPATH)"; then echo "$MSG" >&2; exit 2; fi
    if printf '%s' "$cmd" | grep -Eq "(>>?[[:space:]]*|tee([[:space:]]+-a)?[[:space:]]+)[\"']?\\\$\{?TMPDIR"; then echo "$MSG" >&2; exit 2; fi
    # cp / mv / rsync / install / ln whose LAST argument is in the temp area (copying FROM /tmp is fine)
    if printf '%s' "$cmd" | grep -Eq "(^|[;&|(\`[:space:]])(cp|mv|rsync|install|ln)([[:space:]]+[^;&|]*)?[[:space:]][\"']?($TMPPATH)[^[:space:];&|]*[[:space:]]*([;&|]|$)"; then echo "$MSG" >&2; exit 2; fi
    exit 0 ;;
esac
exit 0
