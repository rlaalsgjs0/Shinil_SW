#!/bin/sh
set -eu
cd "$(dirname "$0")"
: "${UIQS_REVISION:?Set UIQS_REVISION to the candidate commit SHA}"
export UIQS_REVISION
# Validate both historical and current evaluation inputs against the candidate.
# Evaluate, not check: incomplete human review is expected and must not be bypassed.
sh check.sh evaluate initial.json
sh check.sh evaluate evaluation.json
