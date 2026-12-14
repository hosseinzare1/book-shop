#!/usr/bin/env bash
# Generates the local RS256 key pair for JWT access tokens (ADR-0009).
#   private key -> only user-service (signs tokens)
#   public key  -> every service and Kong (verify tokens)
# Output: .secrets/jwt/{private,public}.pem (gitignored). Never commit them.
# Usage: scripts/gen-jwt-keys.sh [--force]
set -euo pipefail

dir="$(cd "$(dirname "$0")/.." && pwd)/.secrets/jwt"
mkdir -p "$dir"

if [[ -f "$dir/private.pem" && "${1:-}" != "--force" ]]; then
  echo "JWT keys already exist in $dir (use --force to replace them)"
  exit 0
fi

command -v openssl >/dev/null || { echo "openssl is required" >&2; exit 1; }

umask 077
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$dir/private.pem" 2>/dev/null
openssl pkey -in "$dir/private.pem" -pubout -out "$dir/public.pem"
# The containers run as a non-root user with another UID: let them read the (local, dev-only) keys.
chmod 644 "$dir/private.pem" "$dir/public.pem"
echo "created $dir/private.pem and $dir/public.pem"
