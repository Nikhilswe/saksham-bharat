#!/usr/bin/env bash
# Copies operator values from backend/.env (never committed) into the saksham/<env>/app secret
# that ECS injects into the services. Usage: scripts/sync-secrets.sh beta
set -euo pipefail
env_name="${1:?usage: scripts/sync-secrets.sh beta|prod}"
env_file="$(dirname "$0")/../backend/.env"
[[ -f "$env_file" ]] || { echo "Missing $env_file" >&2; exit 1; }

# Only these keys go to the secret; anything else in .env stays local.
keys=(LOCAL_TOKEN_SECRET LOCAL_OTP_CODE SARVAM_API_KEY BHASHINI_API_KEY WISPRFLOW_API_KEY)
json="{}"
for key in "${keys[@]}"; do
  value="$(grep -E "^${key}=" "$env_file" | tail -1 | cut -d= -f2- || true)"
  [[ -n "$value" ]] && json="$(jq -c --arg k "$key" --arg v "$value" '. + {($k): $v}' <<<"$json")"
done

name="saksham/${env_name}/app"
if aws secretsmanager describe-secret --secret-id "$name" >/dev/null 2>&1; then
  aws secretsmanager put-secret-value --secret-id "$name" --secret-string "$json" >/dev/null
else
  aws secretsmanager create-secret --name "$name" --secret-string "$json" >/dev/null
fi
echo "Updated $name with: $(jq -r 'keys | join(", ")' <<<"$json")"
