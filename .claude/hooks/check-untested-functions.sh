#!/bin/bash
# PreToolUse hook: warn about untested Convex functions before git commit.
# Only flags functions that are NEW or MODIFIED in staged files — not every
# untested function in the entire codebase (which is too noisy to be useful).
# Non-blocking — prints warnings but allows the commit.

. "$(dirname "$0")/lib.sh"

INPUT=$(jq -r '.tool_input.command // empty')

# Only act on git commit commands — including chained forms like
# `git add -A && git commit -m "..."` (see lib.sh).
is_git_commit_command "$INPUT" || exit 0

PROJECT_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

# Get staged convex/ files (only .ts, excluding _generated and schema)
STAGED_CONVEX=$(cd "$PROJECT_ROOT" && git diff --cached --name-only -- 'convex/' 2>/dev/null \
  | grep -E '\.tsx?$' \
  | grep -v '_generated/' \
  | grep -v '\.d\.ts$')

[ -z "$STAGED_CONVEX" ] && exit 0

# For each staged file, extract new/modified exported function names from the
# staged DIFF, then look for the function's FULL api path in the test files —
# e.g. convex/email/send.ts:sendEmail must appear as `api.email.send.sendEmail`
# (or `internal.email.send.sendEmail`). Matching the full path instead of the
# bare name avoids false passes from same-named functions in other modules or
# mentions in comments.
TEST_DIR="$PROJECT_ROOT/tests"
WARNINGS=""

if [ -d "$TEST_DIR" ]; then
  TEST_CONTENT=$(find "$TEST_DIR" -name '*.test.ts' -exec cat {} + 2>/dev/null)

  while IFS= read -r file; do
    [ -z "$file" ] && continue

    # api path: convex/email/send.ts → email.send ; convex/notes.ts → notes
    MODPATH=$(echo "$file" | sed -E 's|^convex/||; s|\.tsx?$||; s|/|.|g')
    MODPATH_RE=$(echo "$MODPATH" | sed 's/\./\\./g')

    FUNCTIONS=$(cd "$PROJECT_ROOT" && git diff --cached -U0 -- "$file" 2>/dev/null \
      | grep -E '^\+.*export\s+const\s+\w+\s*=\s*(userQuery|userMutation|adminQuery|adminMutation|query|mutation|action|internalQuery|internalMutation|internalAction)\(' \
      | sed -E 's/^\+.*export[[:space:]]+const[[:space:]]+([[:alnum:]_]+)[[:space:]]*=.*/\1/' \
      | sort -u)

    while IFS= read -r fn; do
      [ -z "$fn" ] && continue
      if ! echo "$TEST_CONTENT" | grep -qE "(api|internal)\.$MODPATH_RE\.$fn\b"; then
        WARNINGS="$WARNINGS\n  - $MODPATH.$fn"
      fi
    done <<< "$FUNCTIONS"
  done <<< "$STAGED_CONVEX"
fi

if [ -n "$WARNINGS" ]; then
  # Human-facing: visible in the terminal during a manual `git commit`.
  echo "" >&2
  echo "⚠ New/modified Convex functions without tests:$WARNINGS" >&2
  echo "  Consider adding tests in tests/convex/<service>/" >&2
  echo "" >&2

  # Agent-facing: a PreToolUse hook's stderr on exit 0 is invisible to Claude
  # (debug log only), so also surface as additionalContext. Non-blocking.
  MSG=$(printf '⚠ New/modified Convex functions without tests:%b\n  Consider adding tests in tests/convex/<service>/.' "$WARNINGS")
  jq -n --arg msg "$MSG" \
    '{hookSpecificOutput: {hookEventName: "PreToolUse", additionalContext: $msg}}'
fi

exit 0
