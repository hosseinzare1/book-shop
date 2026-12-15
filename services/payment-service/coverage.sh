#!/bin/sh
set -eu
mkdir -p coverage
# Measure hand-written core code across packages, including the real RPC tests.
packages=$(go list ./internal/... | grep -v '/gen/' | paste -sd, -)
go test -race -coverpkg="$packages" -coverprofile=coverage/core.out ./...
go tool cover -func=coverage/core.out > coverage/functions.txt
tail -1 coverage/functions.txt
awk '/^total:/ {ok = ($3 + 0 >= 70)} END {exit !ok}' coverage/functions.txt
