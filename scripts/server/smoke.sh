#!/usr/bin/env bash
# Is the public site working? Usage: scripts/server/smoke.sh https://shop.example.com
# CURL_OPTS adds curl options, for example --cacert or --resolve in the rehearsal.
set -uo pipefail

base=${1:?usage: $0 <base url>}
read -ra extra <<<"${CURL_OPTS:-}"

check() { # path expected-status [text the answer must contain]
  local answer status
  for _ in 1 2 3 4 5 6; do
    answer=$(curl -sS --max-time 15 -w '\n%{http_code}' ${extra[@]+"${extra[@]}"} "$base$1" 2>&1)
    status=${answer##*$'\n'}
    if [[ $status == "$2" && $answer == *"${3:-}"* ]]; then
      echo "  PASS $1 -> $status"
      return 0
    fi
    sleep 5
  done
  echo "  FAIL $1: wanted $2 ${3:-}, got: $(head -c 300 <<<"$answer")"
  return 1
}

failed=0
check /api/books?limit=1 200 '"items":[{' || failed=1
check /login 200 'lang="fa"' || failed=1
check /api/users/me 401 || failed=1
check /api/metrics 404 || failed=1
exit $failed
