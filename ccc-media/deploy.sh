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
dir=""
pkg="/tmp/ccc-media-install-$$.wgt"
trap "rm -rf \"$dir\" \"$pkg\"" EXIT
if [ -x /run/opt/tv-suite/bin/tvauth-cli ]; then
    cli=/run/opt/tv-suite/bin/tvauth-cli
elif [ -x /opt/tv-suite/bin/tvauth-cli ]; then
    dir=$(mktemp -d /run/ccc-media-install.XXXXXX)
    cp /opt/tv-suite/bin/tvauth-cli "$dir/tvauth-cli"
    chmod 700 "$dir/tvauth-cli"
    cli="$dir/tvauth-cli"
else
    echo "tvauth-cli not found on TV; run tv setup first" >&2
    exit 127
fi
cat > "$pkg"
chmod 644 "$pkg"
"$cli" install wgt "$pkg"
' < "$wgt"
