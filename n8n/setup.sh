#!/usr/bin/env bash
# Connects local n8n and local Convex. Safe to run again at any time.
#
#   1. Creates the two HMAC secrets in n8n/.env if they are missing
#   2. Gives Convex the same secrets, plus the n8n webhook URL
#   3. Stores the secrets in n8n as encrypted credentials
#   4. Imports and publishes the workflows in n8n/workflows
#
# Before running: `npx convex dev` is running, `docker compose up -d` is done,
# and you have created the n8n owner account at http://localhost:5678.
set -euo pipefail
cd "$(dirname "$0")"

N8N_URL="${N8N_URL:-http://localhost:5678}"
CONVEX_SITE_URL="${CONVEX_SITE_URL:-http://host.docker.internal:3211}" # Convex, as seen from the n8n container
ENV_FILE="${ENV_FILE:-.env}"
in_n8n() { ${N8N_EXEC:-docker compose exec -T n8n} "$@"; }
restart_n8n() { ${N8N_RESTART:-docker compose restart n8n}; }

die() { echo "Error: $*" >&2; exit 1; }
# Reads KEY from a .env file without executing the file.
read_env() { { grep -E "^$2=" "$1" 2>/dev/null || true; } | tail -n1 | cut -d= -f2- | sed -E "s/^[\"']//; s/[\"'][[:space:]]*\$//"; }
# Waits up to a minute for n8n, then prints its settings. While starting, n8n
# answers every URL with "200 n8n is starting up", so the status isn't enough.
n8n_settings() {
  local body
  for _ in $(seq 60); do
    body=$(curl -fsS "$N8N_URL/rest/settings" 2>/dev/null) || body=
    case "$body" in *showSetupOnFirstLoad*) echo "$body"; return ;; esac
    sleep 1
  done
  return 1
}

[ -f "$ENV_FILE" ] || die "$ENV_FILE not found. Copy .env.example to .env and fill it in."
settings=$(n8n_settings) || die "n8n isn't reachable at $N8N_URL. Run: docker compose up -d"
case "$settings" in *'"showSetupOnFirstLoad":true'*) die "Create the n8n owner account at $N8N_URL first, then run this again." ;; esac

for key in CONVEX_TO_N8N_SECRET N8N_TO_CONVEX_SECRET; do
  if [ -z "$(read_env "$ENV_FILE" $key)" ]; then
    sed -i.bak "/^$key=/d" "$ENV_FILE" && rm -f "$ENV_FILE.bak"
    printf '%s=%s\n' "$key" "$(openssl rand -hex 32)" >> "$ENV_FILE"
    echo "Generated $key"
  fi
done
export CONVEX_TO_N8N_SECRET N8N_TO_CONVEX_SECRET DISCORD_WEBHOOK_URL
CONVEX_TO_N8N_SECRET=$(read_env "$ENV_FILE" CONVEX_TO_N8N_SECRET)
N8N_TO_CONVEX_SECRET=$(read_env "$ENV_FILE" N8N_TO_CONVEX_SECRET)
DISCORD_WEBHOOK_URL=$(read_env "$ENV_FILE" DISCORD_WEBHOOK_URL)
[ -n "$DISCORD_WEBHOOK_URL" ] || DISCORD_WEBHOOK_URL=$(read_env ../.env.local DISCORD_WEBHOOK_URL)
[ -n "$DISCORD_WEBHOOK_URL" ] || die "Set DISCORD_WEBHOOK_URL in n8n/.env (Discord: channel settings > Integrations > Webhooks)."

echo "Configuring Convex..."
(
  cd "${CONVEX_DIR:-..}"
  npx convex env set CONVEX_TO_N8N_SECRET "$CONVEX_TO_N8N_SECRET"
  npx convex env set N8N_TO_CONVEX_SECRET "$N8N_TO_CONVEX_SECRET"
  npx convex env set N8N_NOTIFY_WEBHOOK_URL "$N8N_URL/webhook/lendloop-request-notification"
) >/dev/null

echo "Importing n8n credentials..."
# The ids match the ones the workflow files refer to. The file exists only
# inside the container, only while it is being imported.
node -e '
const e = process.env;
console.log(JSON.stringify([
  { id: "lendloopVerifyConvex", name: "LendLoop: verify requests from Convex", type: "crypto", data: { hmacSecret: e.CONVEX_TO_N8N_SECRET } },
  { id: "lendloopSignConvex", name: "LendLoop: sign requests to Convex", type: "crypto", data: { hmacSecret: e.N8N_TO_CONVEX_SECRET } },
  { id: "lendloopDiscord", name: "LendLoop: Discord webhook", type: "discordWebhookApi", data: { webhookUri: e.DISCORD_WEBHOOK_URL } },
  { id: "lendloopSmtp", name: "LendLoop: SMTP", type: "smtp", data: { host: "mailpit", port: 1025, secure: false, disableStartTls: true, user: "", password: "" } },
]))' | in_n8n sh -c 'umask 077; trap "rm -f /tmp/credentials.json" EXIT; cat > /tmp/credentials.json; n8n import:credentials --input=/tmp/credentials.json'

echo "Importing workflows..."
# The error handler goes first, because the other two refer to it.
for file in workflows/3-*.json workflows/1-*.json workflows/2-*.json; do
  id=$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).id' "$file")
  sed "s|http://host.docker.internal:3211|$CONVEX_SITE_URL|g" "$file" |
    in_n8n sh -c "cat > /tmp/workflow.json && n8n import:workflow --input=/tmp/workflow.json && n8n publish:workflow --id=$id; code=\$?; rm -f /tmp/workflow.json; exit \$code"
done

echo "Restarting n8n so the published workflows take effect..."
restart_n8n >/dev/null
n8n_settings >/dev/null || die "n8n didn't come back after the restart. See: docker compose logs n8n"
echo "Done. Workflows: $N8N_URL   Test inbox: http://localhost:8025"
