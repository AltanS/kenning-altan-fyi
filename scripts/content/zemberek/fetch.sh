#!/usr/bin/env bash
# Put the pinned Zemberek jar (Apache-2.0) under .data/, which git ignores. Nothing of it ships.
set -euo pipefail
version=0.22.0
sha=66583a57ffc0bd28e0da8bbd14ebb5eba24fd6e9a5b0c7b5e35e5b887fb902b4
dir="$(cd "$(dirname "$0")/../../.." && pwd)/.data/zemberek"
mkdir -p "$dir"
curl -sSfL -o "$dir/zemberek-full.jar.part" \
  "https://github.com/ahmetaa/zemberek-nlp/releases/download/$version/zemberek-full.jar"
echo "$sha  $dir/zemberek-full.jar.part" | sha256sum -c -
mv "$dir/zemberek-full.jar.part" "$dir/zemberek-full.jar"
