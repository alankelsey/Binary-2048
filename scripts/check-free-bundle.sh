#!/usr/bin/env bash
# Fails if the static free-edition site contains secret names, Mongo URIs, or /api calls.
set -euo pipefail
dir="${1:-dist/free}"
pattern='BINARY2048_[A-Z_]+|AUTH_SECRET|NEXTAUTH_SECRET|AUTH_GITHUB_SECRET|mongodb(\+srv)?://|["'\''`]/api/'
if grep -rEn "$pattern" "$dir" --include='*.js' --include='*.html' --include='*.css'; then
  echo "Free bundle check failed: server secrets or API calls found in $dir" >&2
  exit 1
fi
echo "Free bundle check passed ($dir)"
