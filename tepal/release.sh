#!/usr/bin/env bash
# Builds Tepal from the pushed main and publishes it as a GitHub release, which update.sh installs.
# .github/workflows/tepal-release.yml does this for every change that reaches main.
#
#   bash tepal/release.sh             build and publish
#   bash tepal/release.sh --dry-run   build into tepal/out and stop
#   bash tepal/release.sh --publish   publish the build in tepal/out, as a draft with DRAFT=true
set -euo pipefail
cd "$(dirname "$0")/.."

REPO=PunGrumpy/tepal
OUT=tepal/out
die() { echo "release: $*" >&2; exit 1; }

build() {
  local app commit release sum
  # The app loads this build, so it carries the version of the T3 Code release that was merged last.
  app=$(git describe --tags --abbrev=0 --match 'v*-nightly.*')
  app=${app#v}
  commit=$(git rev-parse HEAD)
  release=tepal-${app#*-nightly.}-${commit:0:7}
  # On GitHub the build would otherwise take this repository for the app's own and link to release notes that don't exist.
  (cd apps/web && APP_VERSION=$app T3CODE_DESKTOP_UPDATE_REPOSITORY=pingdotgg/t3code vp build)
  rm -rf "${OUT:?}"
  mkdir -p "$OUT/stage"
  cp -R apps/web/dist "$OUT/stage/app"
  find "$OUT/stage/app" -name '*.map' -delete
  cp tepal/update.sh "$OUT/stage/update.sh"
  cp tepal/update.sh "$OUT/update.sh"
  tar -czf "$OUT/tepal.tar.gz" -C "$OUT/stage" app update.sh
  if command -v sha256sum >/dev/null; then sum=$(sha256sum "$OUT/tepal.tar.gz"); else sum=$(shasum -a 256 "$OUT/tepal.tar.gz"); fi
  printf 'release=%s\napp=%s\ncommit=%s\nsha256=%s\n' "$release" "$app" "$commit" "${sum%% *}" | tee "$OUT/release.txt"
}

publish() {
  local app commit release
  field() { sed -n "s/^$1=//p" "$OUT/release.txt"; }
  app=$(field app) commit=$(field commit) release=$(field release)
  [ "$commit" = "$(git rev-parse HEAD)" ] || die "tepal/out was built from another commit"
  if [ "$(gh release view "$release" --repo "$REPO" --json isDraft --jq .isDraft 2>/dev/null)" = false ]; then
    echo "release: $release is already published"
    return
  fi
  gh release create "$release" --repo "$REPO" --target "$commit" --draft="${DRAFT:-false}" --title "Tepal for T3 Code $app" \
    --notes "For T3 Code $app or newer. Install or update with [update.sh](https://github.com/$REPO#install)." \
    "$OUT/tepal.tar.gz" "$OUT/release.txt" "$OUT/update.sh"
}

[ -z "$(git status --porcelain)" ] || die "commit your changes first"
if [ "${1:-}" != --dry-run ]; then
  [ "$(git ls-remote "https://github.com/$REPO.git" refs/heads/main | cut -f1)" = "$(git rev-parse HEAD)" ] || die "push this commit to main first"
fi
if [ "${1:-}" != --publish ]; then build; fi
if [ "${1:-}" != --dry-run ]; then publish; fi
