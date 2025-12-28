#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

echo "== docs/CONTEXT.md =="
sed -n '1,200p' docs/CONTEXT.md
echo

echo "== AGENTS.md =="
sed -n '1,200p' AGENTS.md
echo

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "== git =="
  echo "not a git repo (run: git init)"
  exit 0
fi

echo "== git status =="
git status
echo

echo "== git log -n 20 --oneline =="
git log -n 20 --oneline
echo

echo "== git diff =="
git diff
