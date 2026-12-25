#!/bin/sh
# 一式（assets/kit）を、一時のリポジトリに入れて確かめる。一式を直したら流す。
#   sh test_kit.sh
# 入れる → 書き残しが出る → 印を埋める → 書き残しがない → 録画が読める → guard と records のテスト → 版を上げても変わらない
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
git init -q "$T/app"
cd "$T/app"

python3 "$HERE/install.py" "$T/app" --repo example-owner/kit-test --title 確かめ用のアプリ --users 確かめる人 >/dev/null
if python3 "$HERE/install.py" --check "$T/app" >/dev/null; then echo "NG：入れた直後に書き残しが出ない"; exit 1; fi
# 印を埋める（中身は何でもよい）
python3 - "$T/app" <<'PY'
import re, sys
from pathlib import Path
for p in Path(sys.argv[1]).rglob('*'):
    if p.is_file() and '.git' not in p.parts:
        s = p.read_text(encoding='utf-8')
        n = re.sub(r'【アプリごとに書く：[^】]*】', '確かめ用', s)
        if n != s:
            p.write_text(n, encoding='utf-8')
PY
python3 "$HERE/install.py" --check "$T/app"
grep -q 'example-owner/kit-test' CLAUDE.md || { echo "NG：リポジトリ名が入っていない"; exit 1; }
grep -q 'INTERNAL = {"OWNER", "MEMBER", "COLLABORATOR"}' .claude/hooks/guard.py || { echo "NG：guard.py の OWNER が置き換わった"; exit 1; }
node --check .github/scripts/record.mjs || { echo "NG：録画（record.mjs）が読めない"; exit 1; }
node --check .github/scripts/screenshot.mjs || { echo "NG：撮影（screenshot.mjs）が読めない"; exit 1; }
node --check .github/scripts/film-data.mjs || { echo "NG：動画のもと（film-data.mjs）が読めない"; exit 1; }
node --check .github/scripts/movie.mjs || { echo "NG：動画（movie.mjs）が読めない"; exit 1; }
node --check .github/scripts/film/film.js || { echo "NG：フィルムの画面（film/film.js）が読めない"; exit 1; }
python3 .claude/hooks/test_guard.py | tail -1
python3 .github/scripts/test_records.py 2>&1 | tail -1
python3 .github/scripts/test_todo.py 2>&1 | tail -1
python3 .github/scripts/test_reviewers.py 2>&1 | tail -1
python3 .github/scripts/test_flow.py 2>&1 | tail -1
python3 .github/scripts/test_backlog.py 2>&1 | tail -1
python3 .github/scripts/test_finished.py 2>&1 | tail -1
python3 .github/scripts/test_resume.py 2>&1 | tail -1
python3 .github/scripts/backlog.py
python3 .github/scripts/test_allocate.py 2>&1 | tail -1
python3 .github/scripts/allocate.py check
python3 .github/scripts/allocate.py apply --records "$T" --models docs/backlog/TEMPLATE-models.md --agents .claude/agents >/dev/null || { echo "NG：割り当てを定義に書けない"; exit 1; }
python3 .github/scripts/allocate.py apply --records "$T" --agents .claude/agents
python3 "$HERE/install.py" --upgrade "$T/app" | grep -v 'agentorg.json' || true
echo "OK：一式は入り、確かめが通った"
