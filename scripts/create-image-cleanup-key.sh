#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 || -z "${API_KEY_BUCKET:-}" ]]; then
  echo "Usage: API_KEY_BUCKET=<bucket> bash scripts/create-image-cleanup-key.sh <name>" >&2
  exit 1
fi

name="$1"
if [[ ! "$name" =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]*$ ]]; then
  echo "Key name must start with a letter or digit and contain only letters, digits, dots, underscores or hyphens." >&2
  exit 1
fi

cd "$(dirname "${BASH_SOURCE[0]}")/.."

exec sbt "scripts/runMain com.gu.mediaservice.scripts.key.CreateKeyV2 --name=$name --type=developer --permissions=grid_access,edit_metadata,delete_image,delete_crops_or_usages --expiry=day"
