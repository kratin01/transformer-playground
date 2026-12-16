#!/usr/bin/env bash
# Run on the EC2 host after both Git refs have been received.
set -euo pipefail
repo="$HOME/transformer-playground.git"
web=/var/www/transformerplayground.store
cd "$repo"
exec 9>publish.lock
flock -n 9
test "$(git rev-parse refs/heads/main)" = "$1"
test "$(git rev-parse refs/heads/site)" = "$2"
test "$(git rev-parse "$2^1")" = "$1"
test -d "$web/model"
stage=$(mktemp -d "$repo/release.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
git archive "$2" | tar -x -C "$stage"
test -s "$stage/index.html"
test -d "$stage/assets"
test -s "$stage/model.sha256"
# A frontend release can only use the matching, already provisioned checkpoint.
(cd "$web" && sha256sum --check --strict --quiet "$stage/model.sha256")
echo 'Model files verified'
rsync -rt --chmod=D755,F644 "$stage/assets/" "$web/assets/"
rsync -t --chmod=F644 "$stage/"{mark.svg,THIRD-PARTY.txt,GPT2-LICENSE.txt,BERT-LICENSE.txt} "$web/"
# Keep old hashed assets available for tabs that opened before this release.
rsync -t --chmod=F644 "$stage/index.html" "$web/index.html"
cmp "$stage/index.html" "$web/index.html"
for item in "$stage"/assets/*; do cmp "$item" "$web/assets/${item##*/}"; done
printf '%s %s\n' "$1" "$2" > deployed.tmp
mv -f deployed.tmp deployed
echo "Published source $1 from site $2"
