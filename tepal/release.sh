#!/usr/bin/env bash
# Builds Tepal from the pushed main and publishes it as a GitHub release, which update.sh installs.
#
#   bash tepal/release.sh             publish
#   bash tepal/release.sh --dry-run   build into tepal/out and stop
set -euo pipefail
cd "$(dirname "$0")/.."

REPO=PunGrumpy/tepal
OUT=tepal/out
die() { echo "release: $*" >&2; exit 1; }

[ -z "$(git status --porcelain)" ] || die "commit your changes first"
# The app loads this build, so it carries the version of the T3 Code release that was merged last.
app=$(git describe --tags --abbrev=0 --match 'v*-nightly.*')
app=${app#v}
commit=$(git rev-parse HEAD)
release=tepal-${app#*-nightly.}-${commit:0:7}

if [ "${1:-}" != --dry-run ]; then
  [ "$(git ls-remote "https://github.com/$REPO.git" refs/heads/main | cut -f1)" = "$commit" ] || die "push this commit to main first"
fi

(cd apps/web && APP_VERSION=$app vp build)
rm -rf "${OUT:?}"
mkdir -p "$OUT/stage"
cp -R apps/web/dist "$OUT/stage/app"
find "$OUT/stage/app" -name '*.map' -delete
cp tepal/update.sh "$OUT/stage/update.sh"
cp tepal/update.sh "$OUT/update.sh"
tar -czf "$OUT/tepal.tar.gz" -C "$OUT/stage" app update.sh
if command -v sha256sum >/dev/null; then sum=$(sha256sum "$OUT/tepal.tar.gz"); else sum=$(shasum -a 256 "$OUT/tepal.tar.gz"); fi
printf 'release=%s\napp=%s\ncommit=%s\nsha256=%s\n' "$release" "$app" "$commit" "${sum%% *}" | tee "$OUT/release.txt"

[ "${1:-}" != --dry-run ] || exit 0
gh release create "$release" --repo "$REPO" --target "$commit" --title "Tepal for T3 Code $app" \
  --notes "For T3 Code $app or newer. Install or update with [update.sh](https://github.com/$REPO#install)." \
  "$OUT/tepal.tar.gz" "$OUT/release.txt" "$OUT/update.sh"
