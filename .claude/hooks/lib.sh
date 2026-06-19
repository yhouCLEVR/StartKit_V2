#!/bin/bash
# Shared helpers for the .claude/hooks shell scripts. Source it:
#   . "$(dirname "$0")/lib.sh"

# strip_quoted "<command>" — blank out single/double-quoted string contents so
# flag checks don't false-positive on text inside commit messages etc.
strip_quoted() {
  echo "$1" | sed -E "s/\"[^\"]*\"/\"\"/g; s/'[^']*'/''/g"
}

# is_git_commit_command "<command>" — true if ANY sequence segment of the
# command is a `git commit`. Segments split on `&&`, `||`, and `;` so the
# common chained form `git add -A && git commit -m ...` is caught — a plain
# prefix match misses it and silently skips every pre-commit check. Pipe
# stages are not split: `git commit` never meaningfully follows a pipe.
is_git_commit_command() {
  local seg
  while IFS= read -r seg; do
    # trim leading whitespace and a possible subshell paren
    seg="${seg#"${seg%%[![:space:]]*}"}"
    seg="${seg#(}"
    seg="${seg#"${seg%%[![:space:]]*}"}"
    case "$seg" in
      "git commit"|"git commit "*) return 0 ;;
    esac
    # `git -C dir commit`, `git -c key=val commit`, etc. (-C/-c take a
    # separate argument; other global flags are single tokens).
    if echo "$seg" | grep -qE '^git[[:space:]]+(-[Cc][[:space:]]+[^[:space:]]+[[:space:]]+|-[^[:space:]]+[[:space:]]+)+commit([[:space:]]|$)'; then
      return 0
    fi
  done <<EOF
$(echo "$1" | awk '{ gsub(/&&|\|\||;/, "\n"); print }')
EOF
  return 1
}
