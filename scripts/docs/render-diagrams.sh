#!/usr/bin/env bash
# Renders the Mermaid diagrams in docs/ to SVG and PNG (used in the report and PDFs).
#
# Only diagrams marked with an HTML comment on the line before the ```mermaid fence are
# exported, so every file gets a stable, descriptive name:
#
#   <!-- diagram: checkout-success -->
#   ```mermaid
#   sequenceDiagram ...
#   ```
#
# Output: <folder of the .md file>/img/<name>.svg and .png
# Usage:  ./scripts/docs/render-diagrams.sh   (or: make diagrams)
# Needs only Docker (mermaid-cli runs in its official image). Works with macOS' bash 3.2.
set -euo pipefail

cd "$(dirname "$0")/../.."
MMDC_IMAGE="${MMDC_IMAGE:-minlag/mermaid-cli:12.0.1}"
DOC_DIRS="docs/architecture docs/database"

work=$(mktemp -d "${TMPDIR:-/tmp}/bookshop-diagrams.XXXXXX")
trap 'rm -rf "$work"' EXIT

# 1) Extract every marked diagram into $work/<doc-dir>/<name>.mmd
count=0
for md in $(find $DOC_DIRS -name '*.md' | sort); do
  dir=$(dirname "$md")
  mkdir -p "$work/$dir"
  awk -v out="$work/$dir" -v src="$md" '
    /<!-- diagram: [a-z0-9-]+ -->/ { match($0, /diagram: [a-z0-9-]+/); name = substr($0, RSTART + 9, RLENGTH - 9); next }
    name != "" && /^```mermaid/ { file = out "/" name ".mmd"; capture = 1; next }
    capture && /^```/ { capture = 0; close(file); print name; name = ""; next }
    capture { print > file }
  ' "$md" > "$work/names.txt"
  while read -r name; do
    [[ -z "$name" ]] && continue
    echo "  $md -> $dir/img/$name.{svg,png}"
    count=$((count + 1))
  done < "$work/names.txt"
done
echo "Found $count diagrams."

# 2) Render them all in one container (starting Chromium once per file is the slow part).
mkdir -p $(for d in $DOC_DIRS; do echo "$d/img"; done)
docker run --rm -u "$(id -u):$(id -g)" \
  -v "$PWD:/data" -v "$work:/work:ro" \
  --entrypoint sh "$MMDC_IMAGE" -c '
    set -e
    for mmd in $(cd /work && find docs -name "*.mmd" | sort); do
      dir=$(dirname "$mmd"); name=$(basename "$mmd" .mmd)
      for fmt in svg png; do
        /home/mermaidcli/node_modules/.bin/mmdc -p /puppeteer-config.json -q \
          -i "/work/$mmd" -o "/data/$dir/img/$name.$fmt" -b white -s 2
      done
    done'
echo "Done."
