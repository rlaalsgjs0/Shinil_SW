#!/bin/sh
set -eu
cd "$(dirname "$0")"
revision=${UIQS_REVISION:-$(cat upstream-revision)}
case "$revision" in
  *[!0-9a-f]*|"") echo "UIQS revision must be a full lowercase commit SHA" >&2; exit 2 ;;
esac
test "${#revision}" -eq 40 || { echo "UIQS revision must be 40 characters" >&2; exit 2; }
checkout=$(mktemp -d)
trap 'rm -r "$checkout"' EXIT
git -C "$checkout" init -q
git -C "$checkout" fetch -q --depth=1 https://github.com/rlaalsgjs0/UIQS.git "$revision"
git -C "$checkout" checkout -q --detach FETCH_HEAD
test "$(git -C "$checkout" rev-parse HEAD)" = "$revision"
PYTHONPATH="$checkout/src" python3 -c 'from uiqs.cli import main; raise SystemExit(main())' "${1:-check}" "${2:-evaluation.json}"
