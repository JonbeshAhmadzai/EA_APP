#!/usr/bin/env bash
# Put the local base on GitHub Pages, as the only commit of the gh-pages branch.
#
# Usage: deploy_pages.sh [SITE_FOLDER] [REMOTE]
#
# One commit without history keeps the repository small: replaced files would otherwise stay in it
# forever. Pages shows a commit completely or not at all, so readers never see half an update.
# Everything on the branch outside base/ is kept.
set -euo pipefail

root=$(git rev-parse --show-toplevel)
site=$(realpath "${1:-$root/data/site}")
remote=${2:-$(git -C "$root" remote get-url origin)}
limit_mb=900

uv run --project "$root" --no-sync python -m comext_pipeline verify "$site/base/v1"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
git -C "$work" init -q -b new
git -C "$work" fetch -q --depth 1 "$remote" gh-pages
old=$(git -C "$work" rev-parse FETCH_HEAD)
git -C "$work" checkout -q "$old" -- .
rm -rf "$work/base"
cp -r "$site/base" "$work/base"
find "$work/base" -name '*.tmp' -delete

size_mb=$(du -sm --exclude=.git "$work" | cut -f1)
if ((size_mb >= limit_mb)); then
  echo "The site would be $size_mb MB, over the limit of $limit_mb MB" >&2
  exit 1
fi

git -C "$work" add -A
git -C "$work" commit -q -m "Publish the shared base"
# Refuses to overwrite a change made since the fetch.
git -C "$work" push -q --force-with-lease="gh-pages:$old" "$remote" new:gh-pages
echo "Deployed $size_mb MB. Pages needs a minute or two to show it."
