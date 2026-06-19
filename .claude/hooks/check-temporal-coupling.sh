#!/bin/bash
# PreToolUse hook: warn about temporal coupling across module boundaries before git commit.
# Non-blocking — prints warnings but allows the commit.

. "$(dirname "$0")/lib.sh"

COMMAND=$(jq -r '.tool_input.command // empty')

# Only act on git commit commands — including chained forms like
# `git add -A && git commit -m "..."` (see lib.sh).
is_git_commit_command "$COMMAND" || exit 0

PROJECT_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$PROJECT_ROOT" || exit 0

# Analyze last 50 commits for file pairs that change together
# Only look at convex/ files to keep it focused
COUPLED_PAIRS=$(git log --name-only --pretty=format:"---COMMIT---" -50 2>/dev/null | awk '
  /^---COMMIT---$/ {
    if (n > 0) {
      for (i in files) for (j in files) if (i < j) pairs[i","j]++
      for (i in files) count[i]++
    }
    delete files; n=0; next
  }
  /^$/ { next }
  /^convex\// { files[$0]=1; n++ }
  END {
    for (i in files) for (j in files) if (i < j) pairs[i","j]++
    for (i in files) count[i]++
    for (p in pairs) {
      split(p, ab, ",")
      a = ab[1]; b = ab[2]
      # Get top-level module dir (e.g., convex/email, convex/storage)
      na = split(a, pa, "/"); nb = split(b, pb, "/")
      # NOTE: inside END, use `continue` (loop control) not `next` (record
      # control) — BSD/macOS awk rejects `next` in END with "illegal ... next
      # ... from END", which (swallowed by 2>/dev/null) silently disabled this
      # whole check on macOS.
      #
      # Skip top-level convex files (e.g. convex/schema.ts, convex/http.ts) —
      # they are shared infrastructure that legitimately co-changes with every
      # feature (Convex requires a single schema), so coupling to them is not a
      # boundary smell. A real module file has 3+ path segments (convex/mod/x.ts).
      if (na < 3 || nb < 3) continue
      mod_a = pa[1] "/" pa[2]; mod_b = pb[1] "/" pb[2]
      # Skip if same deep module
      if (mod_a == mod_b) continue
      # Skip test files
      if (a ~ /__tests__/ || b ~ /__tests__/) continue
      # Check if they appear together in >60% of commits where either appears
      max_count = (count[a] > count[b]) ? count[a] : count[b]
      if (max_count >= 3 && pairs[p] / max_count > 0.6) {
        printf "  %s <-> %s (changed together in %d/%d commits)\n", a, b, pairs[p], max_count
      }
    }
  }
' 2>/dev/null)

if [ -n "$COUPLED_PAIRS" ]; then
  # Human-facing: visible in the terminal during a manual `git commit`.
  echo "" >&2
  echo "⚠ Greybox Warning: These files have high temporal coupling but live in different modules:" >&2
  echo "$COUPLED_PAIRS" >&2
  echo "  Consider: Should these share a Deep Module boundary?" >&2
  echo "" >&2

  # Agent-facing: a PreToolUse hook's stderr on exit 0 is invisible to Claude
  # (debug log only), so also surface the warning as additionalContext. This
  # reaches the model without blocking the commit.
  MSG=$(printf '⚠ Greybox temporal-coupling warning — these files live in different deep modules but change together often:\n%s\n  Consider whether they should share a Deep Module boundary.' "$COUPLED_PAIRS")
  jq -n --arg msg "$MSG" \
    '{hookSpecificOutput: {hookEventName: "PreToolUse", additionalContext: $msg}}'
fi

exit 0
