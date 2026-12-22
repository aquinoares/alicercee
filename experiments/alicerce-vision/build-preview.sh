#!/usr/bin/env bash
set -euo pipefail
LAB="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$LAB/../.." && pwd)"
cd "$LAB"
npm ci --ignore-scripts --include=dev
npm test
npm run build
mkdir -p "$ROOT/public/vision-lab"
cp -R dist/. "$ROOT/public/vision-lab/"
