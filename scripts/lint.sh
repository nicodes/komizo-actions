#!/usr/bin/env bash
set -euo pipefail
python3 scripts/documentation-policy.py
actionlint
mapfile -d '' -t scripts < <(git ls-files -z -- '*.sh')
shellcheck "${scripts[@]}"
python3 scripts/composite-actions.py .
python3 scripts/workflow-names.py .
python3 scripts/lint-actions.py
node --check connect/connect.cjs
node --check connect/cleanup.cjs
node --check connect/host-keys.cjs
