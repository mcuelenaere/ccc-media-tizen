#!/usr/bin/env bash
# Validates and packages the Tizen web app into out/ccc-media-<version>.wgt (unsigned).
# Use deploy.sh to sign with a Tizen Studio security profile and install on a TV.
set -euo pipefail
cd "$(dirname "$0")"

if command -v node >/dev/null 2>&1; then
    for js in app/api.js app/player.js app/app.js; do
        node --check "$js"
    done
fi

version=$(python3 -c '
import xml.etree.ElementTree as ET
root = ET.parse("app/config.xml").getroot()
print(root.attrib["version"])
')

mkdir -p out
wgt="out/ccc-media-${version}.wgt"
rm -f "$wgt"

(cd app && zip -q -r "../$wgt" . -x '*.DS_Store' '__MACOSX/*')

files=$(unzip -Z1 "$wgt")
for f in config.xml index.html styles.css api.js player.js app.js icon.png; do
    grep -qx "$f" <<<"$files" || { echo "missing from $wgt: $f" >&2; exit 1; }
done

echo "$files" | sed 's/^/  /'
echo "built $wgt"
