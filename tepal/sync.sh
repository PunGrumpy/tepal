#!/usr/bin/env bash
# Merges the newest T3 Code Nightly into the local branch, then checks and builds the result.
# It never pushes or publishes. Run it again after you resolve a conflict or fix a failure.
# .github/workflows/tepal-nightly.yml runs it several times a day.
#
#   bash tepal/sync.sh
#
# Exit codes: 0 up to date or ready to release, 2 merge conflict, 1 anything else that failed.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH=$PWD/node_modules/.bin:$PATH GOMEMLIMIT=${GOMEMLIMIT:-3500MiB}

UPSTREAM=pingdotgg/t3code
die() { echo "sync: $*" >&2; exit 1; }
step() { echo "sync: $*"; }

[ -z "$(git status --porcelain)" ] || die "the checkout has uncommitted changes"
git fetch -q --no-tags "https://github.com/$UPSTREAM.git" 'refs/tags/v*:refs/tags/v*'
main=$(git ls-remote https://github.com/PunGrumpy/tepal.git refs/heads/main | cut -f1)

# The last field is T3 Code's run number. A tag exists before its installers do, so take published ones only.
tag=
for t in $(git tag -l 'v*-nightly.*' | sort -t. -k5,5nr | head -n 5); do
  if [ "$(gh release view "$t" --repo "$UPSTREAM" --json isDraft --jq .isDraft 2>/dev/null)" = false ]; then tag=$t; break; fi
done
[ -n "$tag" ] || die "found no published Nightly"

if git merge-base --is-ancestor "$tag" HEAD; then
  if [ "$(git rev-parse HEAD)" = "$main" ]; then step "already on $tag, and main has it"; exit 0; fi
  step "$tag is merged and waits for a release"
else
  step "merging $tag"
  old=$(git describe --tags --abbrev=0 --match 'v*-nightly.*')
  if ! git merge -q --no-edit "$tag"; then
    git diff --name-only --diff-filter=U
    exit 2
  fi
  step "changed by both T3 Code and Tepal, so look at these:"
  comm -12 <(git diff --name-only "$old" HEAD^1 | sort) <(git diff --name-only "$old" "$tag" | sort)
fi

step "installing packages"
vp i --frozen-lockfile >/dev/null
step "checking types"
# Plain tsc reports TS2871 on a line T3 Code's own check accepts.
if ! types=$(effect-tsgo tsc --noEmit -p apps/web/tsconfig.json --singleThreaded); then
  [ -n "$types" ] || die "the type check stopped without a result"
  types=$(echo "$types" | grep -v ' error TS2871:' || true)
  [ -z "$types" ] || die "type errors:"$'\n'"$types"
fi
step "checking translations"
(cd apps/web && vp exec gt generate --check >/dev/null)

tests=()
while IFS= read -r f; do
  for t in "${f%.*}".test.ts "${f%.*}".test.tsx "${f%.*}".browser.test.tsx; do
    if [ -f "$t" ]; then tests+=("${t#apps/web/}"); fi
  done
done < <(git diff --name-only --diff-filter=d "$tag" HEAD -- apps/web/src)
node apps/web/node_modules/playwright/cli.js install --only-shell chromium
step "running ${#tests[@]} test files beside the code Tepal changes"
(cd apps/web && vp test run --maxWorkers=1 "${tests[@]}")

bash tepal/release.sh --dry-run
step "ready. Pushing this commit to main publishes it."
