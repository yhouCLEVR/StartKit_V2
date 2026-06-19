#!/bin/bash
# Consolidated command blocker — checks Bash tool invocations for disallowed
# patterns and suggests proper tools.
#
# Leading-command checks run on EVERY sequence segment (split on && ; ||), so
# `cd src && cat foo.ts` is caught — not just a bare `cat foo.ts`. Pipe stages
# are deliberately NOT split: `git log | head -5` is legitimate output
# truncation, not file reading.
#
# Flag checks run on a quote-stripped copy of the command so flags inside
# commit messages or echo strings don't false-positive.

. "$(dirname "$0")/lib.sh"

COMMAND=$(jq -r '.tool_input.command // empty')

if [ -z "$COMMAND" ]; then
  exit 0
fi

block() {
  echo "Blocked: $1" >&2
  exit 2
}

STRIPPED=$(strip_quoted "$COMMAND")

# --- Leading-command checks (per sequence segment) ---

while IFS= read -r seg; do
  seg="${seg#"${seg%%[![:space:]]*}"}"   # trim leading whitespace
  seg="${seg#(}"                          # tolerate a leading subshell paren
  seg="${seg#"${seg%%[![:space:]]*}"}"
  case "$seg" in
    cat\ *|head\ *|tail\ *)
      block "Use the Read tool instead of cat/head/tail to read files." ;;
    grep\ *|rg\ *)
      block "Use the Grep tool instead of grep/rg for searching file contents." ;;
    find\ *)
      block "Use the Glob tool instead of find for searching files." ;;
    ls|ls\ *)
      block "Use the Glob tool instead of ls for listing files." ;;
  esac
done <<EOF
$(echo "$COMMAND" | awk '{ gsub(/&&|\|\||;/, "\n"); print }')
EOF

# --- Whole-command checks (patterns can appear anywhere in the command) ---

# File editing: sed -i → Edit tool
if echo "$COMMAND" | grep -qE '\bsed\s+-i'; then
  block "Use the Edit tool instead of sed -i for editing files."
fi

# File editing: awk -i inplace → Edit tool
if echo "$COMMAND" | grep -qE '\bawk\s+-i\s*(inplace)?'; then
  block "Use the Edit tool instead of awk for in-place editing."
fi

# Package managers: npm/yarn → bun, npx → bunx
if echo "$COMMAND" | grep -qE '\bnpm\s+'; then
  block "Use bun instead of npm. This project uses bun exclusively."
fi
if echo "$COMMAND" | grep -qE '\byarn\s+'; then
  block "Use bun instead of yarn. This project uses bun exclusively."
fi
if echo "$COMMAND" | grep -qE '\bnpx\s+'; then
  block "Use bunx instead of npx. This project uses bun exclusively."
fi

# Safety bypass: --no-verify, and the `git commit -n` shorthand for it
if echo "$COMMAND" | grep -qE '\-\-no-verify'; then
  block "Do not use --no-verify. Fix the underlying issue instead of bypassing safety checks."
fi
if echo "$STRIPPED" | grep -qE '\bgit\s+commit[^|;&]*\s-[a-zA-Z]*n[a-zA-Z]*\b'; then
  block "git commit -n is shorthand for --no-verify. Fix the underlying issue instead of bypassing safety checks."
fi

# Writing to auto-generated files via shell (redirection, tee, cp, mv).
# The Edit/Write tools are already blocked for these paths; this closes the
# Bash escape hatch.
if echo "$STRIPPED" | grep -qE '(>{1,2}|\btee\s|\bcp\s|\bmv\s|\brsync\s)[^|;&]*(routeTree\.gen|convex/_generated)'; then
  block "These files are auto-generated (routeTree.gen / convex/_generated). Edit source files instead."
fi

# --- Destructive operations ---

# rm with recursive+force in ANY flag order or spelling (-rf, -fr, -r -f, --recursive --force)
RM_SEG=$(echo "$STRIPPED" | grep -oE '\brm\s[^|;&]*' | head -n1)
if [ -n "$RM_SEG" ]; then
  if echo "$RM_SEG" | grep -qE '(^|\s)(-[a-zA-Z]*[rR]|--recursive)' \
    && echo "$RM_SEG" | grep -qE '(^|\s)(-[a-zA-Z]*f|--force)'; then
    block "rm -rf is not allowed. Remove files individually or ask the user for confirmation."
  fi
fi

# git reset --hard
if echo "$STRIPPED" | grep -qE '\bgit\s+reset\s+--hard\b'; then
  block "git reset --hard is destructive. Use a safer alternative."
fi

# git push --force / -f (but allow --force-with-lease)
PUSH_CHECK=$(echo "$STRIPPED" | sed 's/--force-with-lease[^ ]*//g')
if echo "$PUSH_CHECK" | grep -qE '\bgit\s+push\s+.*--force\b|\bgit\s+push\b.*\s-f\b'; then
  block "git push --force is destructive. Use --force-with-lease if you must force push."
fi

# git clean with a force flag deletes untracked files
if echo "$STRIPPED" | grep -qE '\bgit\s+clean[^|;&]*\s-[a-zA-Z]*[fdx]'; then
  block "git clean deletes untracked files. List them first and remove individually, or ask the user."
fi

# git checkout -- <path> / git checkout . discard working-tree changes
if echo "$STRIPPED" | grep -qE '\bgit\s+checkout\s+([^|;&]*\s)?--(\s|$)' \
  || echo "$STRIPPED" | grep -qE '\bgit\s+checkout\s+\.(\s|$)'; then
  block "git checkout -- discards uncommitted changes. Use git stash if you need to set work aside."
fi

# git restore discards working-tree changes (restore --staged only unstages — allowed)
if echo "$STRIPPED" | grep -qE '\bgit\s+restore\b' \
  && ! echo "$STRIPPED" | grep -qE '\bgit\s+restore\s[^|;&]*--staged'; then
  block "git restore discards uncommitted changes. Use git stash, or git restore --staged to only unstage."
fi

# git branch -D force-deletes unmerged branches
if echo "$STRIPPED" | grep -qE '\bgit\s+branch\s+(-[a-zA-Z]*D|--delete\s+--force)'; then
  block "git branch -D force-deletes unmerged branches. Use -d, or ask the user."
fi

# git stash drop/clear permanently discard stashes
if echo "$STRIPPED" | grep -qE '\bgit\s+stash\s+(drop|clear)\b'; then
  block "git stash drop/clear permanently discards stashed work. Ask the user first."
fi

exit 0
