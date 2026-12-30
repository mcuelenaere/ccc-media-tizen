#!/usr/bin/env bash
# Usage: deploy.sh [user@]<tv address>
# Builds out/ccc-media-<version>.wgt (unsigned) and installs it via tv-authd
# over SSH; tv-authd stages and re-signs the package on the TV itself.
set -euo pipefail
cd "$(dirname "$0")"

if [ $# -lt 1 ]; then
    echo "Usage: $0 [user@]<tv address>" >&2
    exit 1
fi

target=$1
case "$target" in
    *@*) dest=$target ;;
    *)   dest="root@$target" ;;
esac

./build.sh
wgt=$(ls -t out/ccc-media-*.wgt | head -n 1)

ssh -T "$dest" '
set -eu
cli=/run/opt/tv-suite/bin/tvauth-cli
[ -x "$cli" ] || { echo "tvauth-cli not found at $cli; run tv setup first" >&2; exit 127; }
pkg="/tmp/ccc-media-install-$$.wgt"
trap "rm -f \"$pkg\"" EXIT
cat > "$pkg"
chmod 644 "$pkg"
"$cli" install wgt "$pkg"
' < "$wgt"
