#!/usr/bin/env bash
# Uploads images for a PR description and prints the markdown to paste in.
#   scripts/pr-media.sh <branch> <image…>
# They go to the pr-assets branch, which shares no history with main and is
# never merged. Your checkout isn't touched.
set -euo pipefail

[ $# -ge 2 ] || { echo "usage: $0 <branch> <image…>" >&2; exit 1; }
folder=${1//\//-}; shift
repo=$(gh repo view --json url --jq .url)

GIT_INDEX_FILE=$(mktemp -d)/index; export GIT_INDEX_FILE
parent=()
if [ -n "$(git ls-remote --heads origin pr-assets)" ]; then
  git fetch -q origin pr-assets
  tip=$(git rev-parse FETCH_HEAD)
  parent=(-p "$tip")
  git read-tree "$tip"
fi

links=""
for file in "$@"; do
  blob=$(git hash-object -w -- "$file")
  # Named by content, so a new version is never hidden by a cached old one.
  name="$(basename "${file%.*}")-${blob:0:8}.${file##*.}"
  git update-index --add --cacheinfo "100644,$blob,$folder/$name"
  links+="![$(basename "${file%.*}")]($repo/raw/pr-assets/$folder/$name)"$'\n'
done

commit=$(git commit-tree "$(git write-tree)" ${parent[@]+"${parent[@]}"} -m "media for $folder")
git push -q origin "$commit:refs/heads/pr-assets"
printf '%s' "$links"
