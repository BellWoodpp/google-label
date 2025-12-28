#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

NO_BUMP=0
for arg in "$@"; do
  case "$arg" in
    --no-bump)
      NO_BUMP=1
      ;;
    *)
      echo "unknown arg: $arg" >&2
      exit 2
      ;;
  esac
done

bump_manifest_version() {
  python3 - <<'PY'
import json
import re
from pathlib import Path

path = Path("manifest.json")
data = json.loads(path.read_text(encoding="utf-8"))
version = str(data.get("version", "")).strip()
if not version:
  raise SystemExit("manifest.json missing 'version'")

m = re.fullmatch(r"(\\d+)\\.(\\d+)\\.(\\d+)", version)
if not m:
  raise SystemExit(f"unsupported version format: {version!r} (expected X.Y.Z)")

major, minor, patch = map(int, m.groups())
patch += 1
new_version = f"{major}.{minor}.{patch}"
data["version"] = new_version

path.write_text(
  json.dumps(data, ensure_ascii=False, indent=2) + "\n",
  encoding="utf-8",
)
print(new_version)
PY
}

read_manifest_version() {
  python3 - <<'PY'
import json
from pathlib import Path
data = json.loads(Path("manifest.json").read_text(encoding="utf-8"))
print(str(data.get("version","")).strip())
PY
}

make_zip() {
  local version="$1"
  local zipfile="google-label-${version}.zip"
  rm -f "$zipfile"
  zip -r "$zipfile" manifest.json newtab.html newtab.css newtab.js README.md label.png label2.png icons >/dev/null
  echo "$zipfile"
}

echo "== git status =="
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git status
else
  echo "not a git repo"
fi
echo

echo "== bump + zip =="
new_version=""
if [[ "$NO_BUMP" -eq 1 ]]; then
  new_version="$(read_manifest_version)"
  echo "skip bump (current version: ${new_version})"
else
  echo "bumping manifest.json version..."
  new_version="$(bump_manifest_version)"
  echo "new version: ${new_version}"
fi

zipfile="$(make_zip "$new_version")"
echo "zip: ${zipfile}"

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "== 收工 =="
  echo "已生成 zip，但当前目录不是 git 仓库，无法自动保存历史快照。"
  echo
  echo "可执行："
  echo "  git init"
  echo "  git add -A"
  echo "  git commit -m \"WIP: baseline\""
  exit 0
fi

echo
git add -A

if git diff --cached --quiet; then
  echo "== 收工 =="
  echo "暂存区无变更，不创建提交。"
else
  ts="$(date -Iseconds)"
  git commit -m "WIP: shougong v${new_version} ${ts}"
fi

echo
echo "== git log -n 5 --oneline =="
git log -n 5 --oneline

echo
echo "== artifacts =="
echo "${zipfile}"
