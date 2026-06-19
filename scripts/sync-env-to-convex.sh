#!/usr/bin/env bash
# Sync backend environment variables from a dotenv file to the Convex deployment.
#
# Usage: ./scripts/sync-env-to-convex.sh [.env.local]
#
# Only the allow-listed backend vars below are synced. Frontend VITE_* vars
# stay in .env.local for Vite and are never pushed to the deployment.
#
# Written for portability (works on macOS's default bash 3.2 — no associative
# arrays).

set -euo pipefail

ENV_FILE="${1:-.env.local}"

if [ ! -f "$ENV_FILE" ]; then
  echo "Error: $ENV_FILE not found"
  exit 1
fi

# Backend (Convex deployment) variables to sync.
CONVEX_VARS="BETTER_AUTH_SECRET SITE_URL
AUTH_GITHUB_ID AUTH_GITHUB_SECRET AUTH_GOOGLE_ID AUTH_GOOGLE_SECRET
AUTH_MICROSOFT_ID AUTH_MICROSOFT_SECRET AUTH_MICROSOFT_TENANT_ID
AUTH_EMAIL_PASSWORD AUTH_ALLOWED_EMAIL_DOMAINS REQUIRE_EMAIL_VERIFICATION
OPENROUTER_API_KEY DEFAULT_OPENROUTER_MODEL
R2_ENDPOINT R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET
RESEND_API_KEY EMAIL_FROM SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASS SMTP_SECURE
APP_NAME"

# Snapshot current deployment env once ("KEY=value" per line).
CURRENT="$(bunx convex env list 2>/dev/null || true)"

# Read the value of $1 from ENV_FILE (first match), stripping the "KEY=" prefix.
read_env_value() {
  grep -E "^$1=" "$ENV_FILE" | head -n1 | sed -E "s/^$1=//"
}

created=0
updated=0
unchanged=0

echo "Syncing $ENV_FILE → Convex deployment:"

for key in $CONVEX_VARS; do
  value="$(read_env_value "$key")"
  [ -z "$value" ] && continue

  current_line="$(printf '%s\n' "$CURRENT" | grep -E "^$key=" | head -n1 || true)"
  current_value="${current_line#*=}"

  if [ -z "$current_line" ]; then
    echo "  + set $key"
    bunx convex env set "$key" "$value" >/dev/null
    created=$((created + 1))
  elif [ "$current_value" != "$value" ]; then
    echo "  ~ update $key"
    bunx convex env set "$key" "$value" >/dev/null
    updated=$((updated + 1))
  else
    echo "  = unchanged $key"
    unchanged=$((unchanged + 1))
  fi
done

echo "Done — set: $created, updated: $updated, unchanged: $unchanged"
