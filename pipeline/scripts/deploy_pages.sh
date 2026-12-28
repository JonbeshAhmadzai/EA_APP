#!/usr/bin/env bash
# Put the local base on GitHub Pages, as the only commit of the gh-pages branch.
#
# Usage: deploy_pages.sh [SITE_FOLDER] [REMOTE]
#
# One commit without history keeps the repository small: replaced files would otherwise stay in it
# forever. Pages shows a commit completely or not at all, so readers never see half an update.
# Everything on the branch outside base/ is kept. In base/, the files of the version that is live now
# stay for one more deploy: open pages, and browsers with a cached manifest, still ask for them.
#
# Refuses a base that lacks a month of the live one, or has an older download of it. ALLOW_OLDER=1 skips this.
set -euo pipefail

root=$(git rev-parse --show-toplevel)
site=$(realpath "${1:-$root/data/site}")
remote=${2:-$(git -C "$root" remote get-url origin)}
limit_mb=${PAGES_LIMIT_MB:-900}

uv run --project "$root" --no-sync python -m comext_pipeline verify "$site/base/v1"

# Prints a manifest's own name and every file it lists.
listed() {
  uv run --project "$root" --no-sync python -c '
import json, sys
manifest = json.load(open(sys.argv[1]))
files = [*manifest["facts"], *manifest["dimensions"].values()]
print("manifest.json", *(file["path"] for file in files), sep="\n")' "$1/manifest.json"
}
# Copies only listed files, so leftovers of a stopped publish never go online.
copy_base() {
  listed "$1" >"$work/.git/listed" || return
  tar -C "$1" -T "$work/.git/listed" -c | tar -C "$2" -x
}

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
git -C "$work" init -q -b new
git -C "$work" fetch -q --depth 1 "$remote" gh-pages
old=$(git -C "$work" rev-parse FETCH_HEAD)
git -C "$work" checkout -q "$old" -- .
live="$work/.git/live"
mkdir "$live"
if [[ -e "$work/base" ]]; then mv "$work/base" "$live/base"; fi
if [[ -e "$live/base/v1/manifest.json" && "${ALLOW_OLDER:-}" != 1 ]]; then
  uv run --project "$root" --no-sync python -c '
import json, sys
from datetime import datetime
new, live = sys.argv[1:]
try:
    live = json.load(open(live))["months_extracted_at"]
except (ValueError, KeyError):
    sys.exit()  # Damaged: there is nothing to compare with.
new = json.load(open(new))["months_extracted_at"]
older = [
    month
    for month, at in live.items()
    if month not in new or datetime.fromisoformat(new[month]) < datetime.fromisoformat(at)
]
if older:
    sys.exit(f"The live base has newer figures for {len(older)} months, such as {older[0]}")' \
    "$site/base/v1/manifest.json" "$live/base/v1/manifest.json"
fi
mkdir -p "$work/base/v1"
if [[ -e "$live/base/v1/manifest.json" ]] && ! copy_base "$live/base/v1" "$work/base/v1"; then
  echo "Warning: the live base is damaged. Replacing it without keeping its files" >&2
  rm -rf "$work/base/v1"
  mkdir "$work/base/v1"
fi
copy_base "$site/base/v1" "$work/base/v1"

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
