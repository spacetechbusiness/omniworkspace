#!/usr/bin/env bash
# Omnistack REST API with curl (bash, Git Bash, macOS, Linux). Reference: docs/omnistack-api.md
#
#   export OMNI_API=https://omniworkspace-f04j.onrender.com
#   export OMNI_TOKEN=omt1.…                       # from AI Studio → Omnistack → Key setup
#   # or instead of a token: export OMNISTACK_URL=https://… OMNISTACK_KEY=omni_…
#   bash examples/omnistack/test-omnistack.sh
#
# Make a token from here (Kaggle key first, then Omnistack keys):
#   KAGGLE_USER=you KAGGLE_API_TOKEN=KGAT_… OMNISTACK_ADMIN_KEY=… bash examples/omnistack/test-omnistack.sh --setup
set -u
API="${OMNI_API:-http://127.0.0.1:8787}"
API="${API%/}"
H=()
[ -n "${OMNI_TOKEN:-}" ] && H+=(-H "authorization: Bearer $OMNI_TOKEN")
[ -n "${OMNISTACK_URL:-}" ] && H+=(-H "x-omnistack-url: $OMNISTACK_URL")
[ -n "${OMNISTACK_KEY:-}" ] && H+=(-H "x-omnistack-key: $OMNISTACK_KEY")
failed=0

check() { # name expected-status curl-args…
  local name="$1" want="$2"; shift 2
  local out code
  out=$(curl -sS -w '\n%{http_code}' "$@") || { echo "✘ $name: cannot reach $API"; failed=$((failed+1)); return; }
  code="${out##*$'\n'}"
  if [ "$code" = "$want" ]; then echo "✔ $name → $code"; else echo "✘ $name → $code (wanted $want)"; echo "    ${out%$'\n'*}" | head -c 600; echo; failed=$((failed+1)); fi
}

if [ "${1:-}" = "--setup" ]; then
  : "${KAGGLE_USER:?set KAGGLE_USER}" "${KAGGLE_API_TOKEN:?set KAGGLE_API_TOKEN}"
  body=$(printf '{"kaggle":{"username":"%s","token":"%s"},"adminKey":"%s","name":"curl","days":30}' "$KAGGLE_USER" "$KAGGLE_API_TOKEN" "${OMNISTACK_ADMIN_KEY:-}")
  echo "POST $API/api/keys/auto (the answer holds your new token: keep it private)"
  curl -sS -X POST "$API/api/keys/auto" -H 'content-type: application/json' --data-binary @- <<<"$body"
  echo
  exit 0
fi

echo "Omnistack REST API test through $API"
check "info"     200 "$API/api/omnistack" "${H[@]}"
check "health"   200 "$API/api/omnistack/health" "${H[@]}"
check "usage"    200 "$API/api/omnistack/usage" "${H[@]}"
check "ask text" 200 -X POST "$API/api/omnistack" "${H[@]}" -H 'content-type: application/json' \
  -d '{"text":"In one sentence, what can you do?","outputs":["text"],"tier":"auto","max_tokens":200}'
check "empty body → 400" 400 -X POST "$API/api/omnistack" "${H[@]}" -H 'content-type: application/json' -d '{}'
check "bad job id → 400" 400 "$API/api/omnistack/jobs/not-a-job" "${H[@]}"
[ -n "${OMNI_TOKEN:-}" ] && check "token info" 200 "$API/api/keys/token" -H "authorization: Bearer $OMNI_TOKEN"

if [ "$failed" = 0 ]; then echo "All checks passed."; else echo "$failed check(s) failed."; exit 1; fi
