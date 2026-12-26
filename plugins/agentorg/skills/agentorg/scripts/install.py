"""エージェント部隊の一式（assets/kit）を、アプリの名前などを入れてアプリのリポジトリにコピーする。

    python install.py <アプリのリポジトリのルート> --repo <持ち主/リポジトリ名> --title <アプリの正式名>
                      --users <作るものを使う人>
        初めて入れる。憲法・CLAUDE.md・10体の定義・違憲審査フック・起こす仕組み・記録の仕組み・test.yml を置く。
        既に一式があれば、上書きせずに止まる。

    python install.py --upgrade <リポジトリのルート>
        仕組みのファイル（guard.py・test_guard.py・settings.json・agents.yml・test.yml・records.py・moved.py・
        test_records.py・record.mjs・screenshot.mjs・運用記録のひな形）だけを、この版のものに置き換える。アプリごとに書いたもの（憲法・CLAUDE.md・
        10体の定義・README）は変えずに、この版の雛形と違うことだけを知らせる（人間が読んで取り込む。憲法は人間だけが変える）。

    python install.py --check <リポジトリのルート>
        「【アプリごとに書く：…】」や置き換え忘れが残っていないかを確かめる。残っていれば終了コード 1。

例: python install.py ~/Repositories/kakeibo --repo your-account/kakeibo --title 家計の見通し \\
        --users "家計をつける人"

雛形の中の APPNAME・APPTITLE・REPOOWNER・USERS・TODAY・KITVERSION を置き換える。
dot-claude/ は .claude/ に、dot-github/ は .github/ に置く。.gitignore に .claude/worktrees/ を足す。
"""

import argparse
import json
import re
import sys
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
KIT = HERE.parent / 'assets' / 'kit'
PLUGIN_JSON = HERE.parent.parent.parent / '.claude-plugin' / 'plugin.json'
MARK = '【アプリごとに書く'
TOKENS = ('APPNAME', 'APPTITLE', 'REPOOWNER', 'USERS', 'TODAY', 'KITVERSION')
# 仕組みのファイル（アプリごとに書き換えない。--upgrade で置き換える）
MECHANISM = (
    '.claude/hooks/guard.py', '.claude/hooks/test_guard.py', '.claude/settings.json',
    '.github/workflows/agents.yml', '.github/workflows/test.yml', '.github/workflows/movie.yml', '.github/workflows/resume.yml',
    '.github/scripts/resume.py', '.github/scripts/test_resume.py',
    '.github/scripts/records.py', '.github/scripts/moved.py', '.github/scripts/test_records.py',
    '.github/scripts/todo.py', '.github/scripts/test_todo.py', '.github/scripts/reviewers.py', '.github/scripts/test_reviewers.py', '.github/scripts/examples_consent.json', '.github/scripts/test_flow.py',
    '.github/scripts/backlog.py', '.github/scripts/test_backlog.py', 'docs/backlog/TEMPLATE.md',
    '.github/scripts/allocate.py', '.github/scripts/test_allocate.py', 'docs/backlog/TEMPLATE-models.md',
    '.github/scripts/record.mjs', '.github/scripts/screenshot.mjs',
    '.github/scripts/finished.py', '.github/scripts/test_finished.py', '.github/scripts/film-data.mjs', '.github/scripts/movie.mjs', '.github/scripts/film/film.js',
    'docs/records/TEMPLATE.md',
)
WORKTREES_IGNORE = '.claude/worktrees/'
# 入れたときの値（アプリの名前など）と版。版を上げるときと、見える化の画面が使う
STATE = '.claude/agentorg.json'


def kit_version():
    try:
        return json.loads(PLUGIN_JSON.read_text(encoding='utf-8'))['version']
    except (OSError, KeyError, ValueError):
        return '不明'


def target_path(rel):
    """雛形の中の場所から、リポジトリでの場所へ。"""
    for a, b in (('dot-claude/', '.claude/'), ('dot-github/', '.github/')):
        if rel.startswith(a):
            return b + rel[len(a):]
    return rel


def kit_files():
    for src in sorted(KIT.rglob('*')):
        if src.is_file() and src.name != '.DS_Store' and '__pycache__' not in src.parts:
            yield src, target_path(src.relative_to(KIT).as_posix())


def values_of(state):
    owner, name = state['repo'].split('/', 1)
    values = {
        'APPNAME': name, 'APPTITLE': state['title'], 'REPOOWNER': owner, 'USERS': state['users'],
        'TODAY': state['installed'], 'KITVERSION': state['version'],
    }
    # 長い名前から置き換える（APPNAME より先に APPTITLE を、のように順を固定する）
    return dict(sorted(values.items(), key=lambda kv: -len(kv[0])))


def fill(text, values):
    for k, v in values.items():
        text = re.sub(rf'(?<![A-Za-z_]){k}(?![A-Za-z_])', lambda _m, v=v: v, text)
    return text


def write_state(dest, state):
    out = dest / STATE
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(state, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'{out} に、入れたときの値と版（{state["version"]}）を残した。')


def add_gitignore(dest):
    gi = dest / '.gitignore'
    lines = gi.read_text(encoding='utf-8').splitlines() if gi.exists() else []
    if WORKTREES_IGNORE in lines:
        return
    if '.claude/' in lines or '.claude' in lines:
        print(f'注意：{gi} が .claude/ を丸ごと除いている。このままでは定義とフックがコミットされない。その行を外す。')
    with gi.open('a', encoding='utf-8') as f:
        if lines and lines[-1].strip():
            f.write('\n')
        f.write('# エージェントの作業場所（Claude Code の isolation: worktree が作る）。コミットしない\n')
        f.write(WORKTREES_IGNORE + '\n')
    print(f'{gi} に {WORKTREES_IGNORE} を足した。')


def install(a):
    dest = Path(a.dest).expanduser()
    if not re.fullmatch(r'[\w.-]+/[\w.-]+', a.repo):
        sys.exit(f'--repo は「持ち主/リポジトリ名」の形にする（{a.repo!r}）。')
    if not (dest / '.git').exists():
        sys.exit(f'{dest} は Git のリポジトリではない。アプリのリポジトリを clone してから入れる。')
    for p in ('CONSTITUTION.md', '.claude/agents', '.github/workflows/agents.yml'):
        if (dest / p).exists():
            sys.exit(f'{dest / p} が既にある。上書きしない。版を上げるなら --upgrade を使う。')
    for p in ('CLAUDE.md', 'AGENTS.md', '.github/workflows/test.yml'):
        if (dest / p).exists():
            sys.exit(f'{dest / p} が既にある。中身を一式の {p} に移す（CLAUDE.md なら「このアプリについて」）か、'
                     f'名前を変えてから、もう一度入れる。')
    today = date.today()
    state = {'repo': a.repo, 'title': a.title, 'users': a.users,
             'installed': f'{today.year}年{today.month}月', 'version': kit_version()}
    values = values_of(state)
    for src, rel in kit_files():
        out = dest / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(fill(src.read_text(encoding='utf-8'), values), encoding='utf-8')
        print(f'{out} を置いた。')
    write_state(dest, state)
    add_gitignore(dest)
    print('\n次に、「【アプリごとに書く：…】」を利用者と書き、--check で残りがないか確かめる。')


def upgrade(a):
    dest = Path(a.dest).expanduser()
    if not (dest / 'CONSTITUTION.md').exists():
        sys.exit(f'{dest} に一式がない。初めてなら --upgrade を付けずに入れる。')
    try:
        state = json.loads((dest / STATE).read_text(encoding='utf-8'))
    except (OSError, ValueError):
        sys.exit(f'{dest / STATE} がない。持ち主/リポジトリ名・正式名・使う人を書いたこのファイルを先に作る'
                 f'（中身の形は SKILL.md の「版を上げる」）。')
    old_version = state.get('version')
    state['version'] = kit_version()
    values = values_of(state)
    by_rel = {rel: src for src, rel in kit_files()}
    for rel in MECHANISM:
        out = dest / rel
        new = fill(by_rel[rel].read_text(encoding='utf-8'), values)
        if out.exists() and out.read_text(encoding='utf-8') == new:
            continue
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(new, encoding='utf-8')
        print(f'{out} を、この版（{old_version} → {state["version"]}）のものに置き換えた。')
    for rel, src in by_rel.items():
        if rel in MECHANISM:
            continue
        out = dest / rel
        new = fill(src.read_text(encoding='utf-8'), values)
        if not out.exists():
            print(f'{out} がない（この版で増えたもの）。雛形 {src} を読んで、要るなら足す。')
        elif out.read_text(encoding='utf-8') != new:
            what = 'アプリごとに書いたところを含む' if MARK in new else 'この版の雛形と違う'
            print(f'{out} は{what}。雛形 {src} と見比べ、取り込むかを人間が決める（憲法は人間だけが変える）。')
    write_state(dest, state)
    add_gitignore(dest)


def check(a):
    dest = Path(a.dest).expanduser()
    left = []
    for _, rel in kit_files():
        out = dest / rel
        if not out.exists():
            left.append(f'{out} がない')
            continue
        for n, line in enumerate(out.read_text(encoding='utf-8').splitlines(), 1):
            if MARK in line or any(re.search(rf'(?<![A-Za-z_]){t}(?![A-Za-z_])', line) for t in TOKENS):
                left.append(f'{out}:{n}: {line.strip()[:100]}')
    if left:
        print('書き残し・置き換え忘れ：')
        print('\n'.join(left))
        sys.exit(1)
    print('書き残し・置き換え忘れはない。')


def main():
    if len(sys.argv) >= 2 and sys.argv[1] in ('--check', '--upgrade'):
        if len(sys.argv) != 3:
            sys.exit(f'使い方：python install.py {sys.argv[1]} <リポジトリのルート>')
        a = argparse.Namespace(dest=sys.argv[2])
        (check if sys.argv[1] == '--check' else upgrade)(a)
        return
    p = argparse.ArgumentParser()
    p.add_argument('dest', help='アプリのリポジトリのルート')
    p.add_argument('--repo', required=True, help='持ち主/リポジトリ名（例：your-account/marubatsu）')
    p.add_argument('--title', required=True, help='アプリの正式名')
    p.add_argument('--users', required=True, help='作るものを使う人')
    install(p.parse_args())


if __name__ == '__main__':
    main()
