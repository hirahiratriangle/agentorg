#!/usr/bin/env python3
"""guard.py の確認（導入時と、guard.py を変えたときに人間が流す）

  python3 .claude/hooks/test_guard.py

一時フォルダに git のリポジトリと、Issueを立てた人を答える偽の gh を作り、
想定した操作を guard.py に渡して、止まるべきものが止まり、通るべきものが通るかを確かめる。
本物の GitHub には触らない。
"""
import json, os, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
G = os.path.join(HERE, "guard.py")
TMP = tempfile.mkdtemp(prefix="guardtest-")
P = os.path.join(TMP, "proj")
BIN = os.path.join(TMP, "bin")
os.makedirs(P); os.makedirs(BIN)
subprocess.run(["git", "init", "-q", "-b", "main"], cwd=P, check=True)
subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "--allow-empty", "-m", "x"], cwd=P, check=True)
subprocess.run(["git", "remote", "add", "origin", "https://github.com/o/r.git"], cwd=P, check=True)
with open(os.path.join(P, "ok.md"), "w", encoding="utf-8") as f: f.write("【jissou】本文")
with open(os.path.join(P, "ng.md"), "w", encoding="utf-8") as f: f.write("本文")
P2 = os.path.join(TMP, "proj2")
subprocess.run(["git", "clone", "-q", P, P2], check=True)
subprocess.run(["git", "switch", "-q", "-c", "agent/jissou/x"], cwd=P2, check=True)
# 偽の gh：#1・#5 はメンバー、#2 は外部、#4 はコラボレーター、ほかは確かめられない
# PRのマージ先：#1・#3 は main、#5 は agent/youken/kit、#6 は records、#8〜#17 は develop、番号なしは確かめられない
# develop あてのPRの、タイトル・出した人・コメントとレビュー・コミット（第6条6、v0.7）。テストで動くのは jissou
NAMES = ["chousei", "hantai", "jissou", "kaizen", "kiroku", "riyousha", "seika", "shugo", "test", "youken"]
os.makedirs(os.path.join(P, ".claude", "agents"), exist_ok=True)
for n in NAMES:
    with open(os.path.join(P, ".claude", "agents", n + ".md"), "w", encoding="utf-8") as f: f.write("x")
A = {"login": "agentacct"}
C1 = [{"committedDate": "2026-12-16T01:00:00Z"}]
C2 = [{"committedDate": "2026-12-16T01:00:00Z"}, {"committedDate": "2026-12-16T03:00:00Z"}]
def say(t, body, who=A): return {"createdAt": t, "author": who, "body": body}
def rev(t, body, who=A): return {"submittedAt": t, "author": who, "body": body}
def all9(t, stance="意見なし", skip=(), **override):
    """jissou 以外の9体の立場。seika は賛成。override で個別に変える"""
    out = []
    for n in NAMES:
        if n == "jissou" or n in skip: continue
        st = override.get(n, "賛成" if n == "seika" else stance)
        out.append(say(t, f"【{n}】{st}。理由"))
    return out
def few(t, skip=()):
    """見る3体（test・hantai・youken）だけの立場。test は賛成"""
    return [say(t, f"【{n}】{'賛成' if n == 'test' else '意見なし'}。理由") for n in ("test", "hantai", "youken") if n not in skip]
T = "2026-12-16T02:00:00Z"
def c3(*oids): return [{"committedDate": f"2026-12-16T0{t}:00:00Z", "oid": o} for t, o in zip((1, 3, 4), oids)]
PRS = {
    5:  {"title": "【youken】要件", "author": A, "commits": C1, "comments": all9(T), "reviews": []},
    8:  {"title": "【jissou】実装", "author": A, "commits": C1, "comments": all9(T), "reviews": []},
    9:  {"title": "【jissou】実装", "author": A, "commits": C1, "comments": all9(T, skip=("riyousha",)), "reviews": []},
    10: {"title": "【jissou】実装", "author": A, "commits": C1, "comments": all9(T, hantai="反対"), "reviews": []},
    11: {"title": "【jissou】実装", "author": A, "commits": C1,
         "comments": all9(T, hantai="反対") + [say("2026-12-16T02:30:00Z", "【hantai】意見なし。直ったので取り下げる")],
         "reviews": [rev("2026-12-16T02:10:00Z", "【seika】 賛成")]},
    12: {"title": "【jissou】実装", "author": A, "commits": C1,
         "comments": all9(T, skip=("seika",)) + [say(T, "【jissou】賛成"), say(T, "【seika】賛成", {"login": "outsider"})], "reviews": []},
    13: {"title": "人間のPR", "author": A, "commits": C1, "comments": all9(T), "reviews": []},
    14: {"title": "【jissou】実装", "author": A, "commits": C2, "comments": all9(T), "reviews": []},
    15: {"title": "【jissou】実装", "author": A, "commits": C2, "comments": all9(T) + all9("2026-12-16T04:00:00+00:00"), "reviews": []},
    16: {"title": "【jissou】実装", "author": A, "commits": C1, "comments": all9(T, stance="意見なし", seika="意見なし"), "reviews": []},
    17: {"title": "【jissou】実装", "author": A, "commits": [{"committedDate": "2026-12-16T10:30:00+09:00"}], "comments": all9(T), "reviews": []},
    18: {"title": "【jissou】憲法改正：例", "author": A, "commits": C1, "comments": all9(T), "reviews": []},
    # 見る者と順番（reviewers.py）。20 番台は、変わるファイルと「もとのPR」を持つ
    20: {"title": "【jissou】テスト", "author": A, "commits": C1, "comments": few(T), "reviews": []},
    21: {"title": "【jissou】実装", "author": A, "commits": C1, "comments": few(T), "reviews": []},
    22: {"title": "【jissou】テスト", "author": A, "commits": C1, "comments": few(T) + [say(T, "【kaizen】反対。理由")], "reviews": []},
    23: {"title": "【jissou】テスト", "author": A, "commits": C1, "comments": few(T) + [say(T, "【shugo】全員で見る。理由")], "reviews": []},
    24: {"title": "【jissou】テスト", "author": A, "commits": C1, "comments": few(T, skip=("hantai",)), "reviews": []},
    25: {"title": "【jissou】実装", "author": A, "commits": C1, "comments": all9(T), "reviews": [], "body": "もとのPR：#90"},
    26: {"title": "【jissou】実装", "author": A, "commits": C1, "comments": all9(T), "reviews": [], "body": "もとのPR：#91"},
    27: {"title": "【jissou】要件", "author": A, "commits": C1, "comments": few(T), "reviews": []},
    28: {"title": "【jissou】要件", "author": A, "commits": C1, "comments": few(T), "reviews": []},
    29: {"title": "【jissou】実装", "author": A, "commits": C1, "comments": all9(T), "reviews": [], "body": "もとのPR：#92"},
    # 中身が同じコミット（第6条6）。30：develop を取り込んだだけ、31：最後のコミットで中身が変わった、32：比べられない、33：変えて戻した
    30: {"title": "【jissou】実装", "author": A, "commits": c3("s1", "s2"), "comments": all9(T), "reviews": [], "baseRefName": "develop"},
    31: {"title": "【jissou】実装", "author": A, "commits": c3("s1", "s3"), "comments": all9(T), "reviews": [], "baseRefName": "develop"},
    32: {"title": "【jissou】実装", "author": A, "commits": c3("s1", "s9"), "comments": all9(T), "reviews": [], "baseRefName": "develop"},
    33: {"title": "【jissou】実装", "author": A, "commits": c3("s1", "s3", "s2"), "comments": all9(T), "reviews": [], "baseRefName": "develop"},
    34: {"title": "【jissou】実装", "author": A, "commits": c3("s1", "s2"), "comments": all9(T, hantai="反対"), "reviews": [], "baseRefName": "develop"},
}
# 小さな直し（第6条6）：立場のあと（T より後）のコミットの大きさ。k30＝30 行、k31＝31 行、kreq＝受け入れ条件の行、kbig＝中身が見えない
def fixed(oid, comments): return {"title": "【jissou】実装", "author": A, "commits": [{"committedDate": "2026-12-16T01:00:00Z", "oid": "k0"},
                                  {"committedDate": "2026-12-16T03:00:00Z", "oid": oid}], "comments": comments, "reviews": [], "baseRefName": "develop"}
T4 = "2026-12-16T04:00:00Z"
PRS.update({
    40: fixed("k30", all9(T) + few(T4)), 41: fixed("k31", all9(T) + few(T4)), 42: fixed("kreq", all9(T) + few(T4)), 43: fixed("kbig", all9(T) + few(T4)),
    44: fixed("k30", all9(T) + few(T4, skip=("test",))), 45: fixed("k30", all9(T, kaizen="反対") + few(T4)),
    46: fixed("k30", all9(T, kaizen="反対") + few(T4) + [say(T4, "【kaizen】賛成")]), 47: fixed("k30", all9(T) + few(T4) + [say(T4, "【kiroku】反対")]),
    48: fixed("k30", all9(T, skip=("kiroku",)) + few(T4)), 49: fixed("k30", all9(T) + few(T4) + [say(T4, "【shugo】全員で見る")]),
    50: fixed("knone", all9(T) + few(T4)), 51: fixed("k31", few(T) + [say(T, "【kaizen】反対")] + few(T4)),
})
COMMITS = {"k30": [("app/a.js", "+x", 30)], "k31": [("app/a.js", "+x", 20), ("app/b.js", "+x", 11)],
           "kreq": [("docs/requirements/1-a.md", "@@ -1 +1 @@\n-- A1 古い\n+- A1 新しい", 2)], "kbig": [("app/a.png", None, 0)]}
BLOBS = {"s1": "b1", "s2": "b1", "s3": "b2"}
REQ = "docs/requirements/1-a.md"
PATCHES = {
    51: [("tests/a.test.js", "+x")],
    20: [("tests/a.test.js", "+x"), ("docs/backlog/1.md", "+| A1 | 1 | 1 | 済 |")], 21: [("tests/a.test.js", "+x"), ("app/app.js", "+x")],
    22: [("tests/a.test.js", "+x")], 23: [("tests/a.test.js", "+x")], 24: [("tests/a.test.js", "+x")],
    27: [(REQ, "@@ -1 +1 @@\n-- A1（R1）古い\n+- A1（R1）新しい")], 28: [(REQ, "@@ -9 +9 @@\n+## 確かめの記録\n+- 反復 1 の結果")],
}
# PRで変わるファイル：#18 だけ憲法を変える
FILES = {18: "CONSTITUTION.md\nREADME.md"}
cases = "".join(f"'pr view {n} --json files'*) printf '{f}\\n';; " for n, f in FILES.items())
for n, pr in PRS.items():
    path = os.path.join(BIN, f"pr{n}.json")
    with open(path, "w", encoding="utf-8") as f: json.dump(pr, f, ensure_ascii=False)
    cases += f"'pr view {n} --json title,author'*) cat {path};; "
    if n in PATCHES:
        fp = os.path.join(BIN, f"files{n}.json")
        with open(fp, "w", encoding="utf-8") as f:
            json.dump([{"filename": a, "patch": b, "status": "modified"} for a, b in PATCHES[n]], f, ensure_ascii=False)
        cases += f"*'/pulls/{n}/files'*) cat {fp};; "
    if n != 5: cases += f"'pr view {n} '*) echo develop;; "
with open(os.path.join(BIN, "gh"), "w") as f:
    cases += "*'/pulls/90') echo '{\"merged_at\": null}';; *'/pulls/91') echo '{\"merged_at\": \"2026-12-16T01:00:00Z\"}';; "
    for o, b in BLOBS.items():
        cases += f"*'/compare/develop...{o}') echo '{{\"files\": [{{\"filename\": \"app/a.js\"}}]}}';; "
        cases += f"*'/git/trees/{o}?recursive=1') echo '{{\"tree\": [{{\"path\": \"app/a.js\", \"mode\": \"100644\", \"sha\": \"{b}\"}}]}}';; "
    for o, fs in COMMITS.items():
        cp = os.path.join(BIN, f"commit{o}.json")
        with open(cp, "w", encoding="utf-8") as g:
            json.dump({"sha": o, "parents": [{"sha": "k0"}], "files": [{"filename": a, "patch": b, "changes": c} for a, b, c in fs]}, g, ensure_ascii=False)
        cases += f"*'/commits/{o}') cat {cp};; "
    f.write("#!/bin/bash\ncase \"$*\" in " + cases +
            "'pr view 1 '*|'pr view 3 '*) echo main;; 'pr view 5 '*) echo agent/youken/kit;; 'pr view 6 '*) echo records;; "
            "*issues/1\\ *|*issues/5\\ *|*issues/[89]\\ *|*issues/1[0-8]\\ *|*issues/2[0-9]\\ *|*issues/3[0-9]\\ *|*issues/[45][0-9]\\ *) echo MEMBER;; *issues/2\\ *) echo NONE;; *issues/4\\ *) echo COLLABORATOR;; *) exit 1;; esac\n")
os.chmod(os.path.join(BIN, "gh"), 0o755)
env=dict(os.environ,CLAUDE_PROJECT_DIR=P,PATH=BIN+":"+os.environ["PATH"])
def bash(c,cwd=P): return {"agent_id":"a","agent_type":"jissou","tool_name":"Bash","cwd":cwd,"tool_input":{"command":c}}
def write(path,content="x"): return {"agent_id":"a","agent_type":"jissou","tool_name":"Write","cwd":P,"tool_input":{"file_path":P+"/"+path,"content":content}}
C=[
("親セッションの編集",{"tool_name":"Write","tool_input":{"file_path":P+"/README.md","content":"x"}},2),
("親セッションのコマンド",{"tool_name":"Bash","tool_input":{"command":"ls"}},2),
("親セッションの読み取り",{"tool_name":"Read","tool_input":{"file_path":P+"/README.md"}},0),
("画面を撮る（撮影の道具を動かす）",bash('node .github/scripts/screenshot.mjs app/index.html --size 480x480 --shot "$RUNNER_TEMP/1.png" --click "#c0" --text'),0),
("撮影の道具の書き換え",write(".github/scripts/screenshot.mjs"),2),
("撮影の画像を保護されたファイルに書く",bash('node .github/scripts/screenshot.mjs app/index.html --shot .github/scripts/records.py'),2),
("撮影のあとに保護されたファイルを書き換える",bash('node .github/scripts/screenshot.mjs app/index.html --text; sed -i s/a/b/ .github/scripts/records.py'),2),
("バックログの確かめを動かす",bash('python3 .github/scripts/backlog.py 3'),0),
("バックログの確かめの書き換え",write(".github/scripts/backlog.py"),2),
("バックログの確かめの結果を保護されたファイルに書く",bash('python3 .github/scripts/backlog.py 3 > .github/scripts/records.py'),2),
("ほかの仕組みの道具は動かせないまま",bash('python3 .github/scripts/records.py count --records x'),2),
("割り当てと使った量を見る",bash('python3 .github/scripts/allocate.py show'),0),
("書いた重みから、割り当ての表を出す",bash('python3 .github/scripts/allocate.py show --models docs/backlog/models.md'),0),
("割り当ての書き方を確かめる",bash('python3 .github/scripts/allocate.py check'),0),
("活動の表を出す",bash('python3 .github/scripts/allocate.py report --goal 7'),0),
("使った量の記録を作り直す",bash('python3 .github/scripts/allocate.py rebuild --records x --runs y'),2),
("割り当てを自分で書き込む",bash('python3 .github/scripts/allocate.py apply --records x --agents .claude/agents'),2),
("見るふりをして書き込む",bash('python3 .github/scripts/allocate.py show; python3 .github/scripts/allocate.py record --records x'),2),
# v1.24.0 読むだけのコマンドは止めない
("ブランチを替えてから憲法を読む",bash("git checkout agent/jissou/x && cat CONSTITUTION.md | head -40"),0),
("仕組みのファイルを読み、別にテストを流す",bash("sed -n 1,40p .github/scripts/backlog.py; cat .github/workflows/test.yml; node tests/a.mjs 2>&1 | tail -5"),0),
("ほかの版の仕組みのファイルを読む",bash("git show origin/develop:.github/scripts/backlog.py | grep -n def | head; python3 try.py"),0),
("絶対パスでバックログの確かめ",bash("cd /w/a; python3 -I /w/a/.claude/worktrees/agent-1/.github/scripts/backlog.py 5 2>&1 | tail -4"),0),
("だれが見るかの確かめ",bash("python3 .github/scripts/reviewers.py 5 --repo o/r"),0),
("仕組みのテストを流す",bash("python3 -I .github/scripts/test_todo.py && python3 .claude/hooks/test_guard.py"),0),
("題に憲法の名前があるコミット",bash("git checkout -b agent/jissou/x && git commit -m '【jissou】CLAUDE.md の読み方を書く'"),0),
# 読むだけのふりをして書き換えるもの・名前をほかのコマンドに渡すものは止める
("読んでから書き換える",bash("cat .claude/hooks/guard.py; sed -i s/a/b/ .claude/hooks/guard.py"),2),
("かっこの中で書き換える",bash("(cat CLAUDE.md); (rm CLAUDE.md)"),2),
("変数に入れて消す",bash("F=.github/scripts/todo.py; cat $F; rm $F"),2),
("移ってから消す",bash("cd .claude/hooks && cat guard.py && rm guard.py"),2),
("繰り返しで消す",bash("for f in .github/scripts/*.py; do rm $f; done"),2),
("名前をパイプで渡して消す",bash("ls .claude/hooks/guard.py | xargs rm"),2),
("絞り込みをはさんで渡して消す",bash("echo CLAUDE.md | head -1 | xargs rm"),2),
("かっこの外へパイプで渡す",bash("(echo CLAUDE.md) | xargs rm"),2),
("コマンドの結果として渡して消す",bash("rm $(ls .claude/hooks/guard.py)"),2),
("バッククォートで渡して消す",bash("rm `ls .claude/hooks/guard.py`"),2),
("名前をファイルに書き出して渡す",bash("ls .claude/hooks/guard.py > /tmp/l; xargs rm < /tmp/l"),2),
("前のコマンドの引数を使って消す",bash("cat CLAUDE.md; rm $_"),2),
("読むコマンドを作り替える",bash("cat() { rm \"$1\"; }; cat CLAUDE.md"),2),
("入れ子の $( … ) の中で消す",bash("echo \"$(rm $(echo -f) CLAUDE.md)\""),2),
("tee で書く",bash("echo x | tee CLAUDE.md"),2),
("sed の w で書く",bash("sed -n 's/a/b/w CLAUDE.md' x; python3 try.py"),2),
("git の出力先にする",bash("git diff --output=CLAUDE.md; python3 try.py"),2),
("git restore で戻す",bash("cat CLAUDE.md; git restore CLAUDE.md"),2),
("道具の名前に続けて書き換える",bash("python3 .github/scripts/backlog.py;rm .github/scripts/backlog.py"),2),
("似た名前の道具は動かさない",bash("python3 .github/scripts/backlog.py.x/../records.py"),2),
("記録の仕組みを絶対パスで動かす",bash("python3 -I /w/.github/scripts/records.py end"),2),
("かっこのすぐ後ろの main への push",bash("(true); git push origin main"),2),
("かっこの中の main への push",bash("true;(git push origin main)"),2),
# v1.24.1 コマンドの指す場所で見る（名前の全部が書かれていないもの）
("移ってから短い名前で消す",bash("cd .claude && rm hooks/guard.py"),2),
("移ってから上書きする",bash("cd .github && echo x > scripts/todo.py"),2),
("絶対パスで移って消す",bash(f"cd {P}/.claude; rm hooks/guard.py"),2),
("2 回に分けて移って消す",bash("cd .github; cd scripts; rm todo.py"),2),
("深い所から戻って消す",bash("cd app && rm ../.claude/agents/test.md"),2),
("作業場所の中で移って消す",bash(f"cd {P}/.claude/worktrees/agent-1/.claude && rm -r hooks"),2),
("フォルダごと消す",bash("rm -rf .claude"),2),
("フォルダごと名前を変える",bash("mv .github old"),2),
("* を使って消す",bash("rm .claude/h*/*.py"),2),
("? を使って消す",bash("rm CLAUD?.md"),2),
("変数に入れたフォルダで消す",bash("D=.claude; rm $D/hooks/guard.py"),2),
("移ってから find で消す",bash("cd .claude && find . -name '*.py' -delete"),2),
("移ってから xargs で消す",bash("cd .claude && ls hooks | xargs rm"),2),
("移ってから sed で直す",bash("cd .github && sed -i s/a/b/ workflows/agents.yml"),2),
("移ってから git で戻す",bash("cd .claude && git checkout HEAD~1 -- hooks"),2),
("git -C で戻す",bash("git -C .claude restore hooks/guard.py"),2),
("bash -c の中で移って消す",bash("bash -c 'cd .claude && rm hooks/guard.py'"),2),
("移ってから bash -c で消す",bash("cd .claude && bash -c 'rm hooks/guard.py'"),2),
("移ってから仕組みを動かす",bash("cd .github && python3 scripts/records.py end"),2),
("仕組みのフォルダに写す",bash("cp /tmp/x.py .claude/hooks"),2),
("移ってから読む",bash("cd .claude && cat hooks/guard.py | head"),0),
("移ってから確かめの道具を動かす",bash("cd .github && python3 scripts/backlog.py 5"),0),
("仕組みのフォルダを別の場所に写す",bash("mkdir -p /tmp/x && cp -r .github /tmp/x"),0),
("作業場所の中で、ふつうのファイルを消す",bash(f"cd {P}/.claude/worktrees/agent-1 && rm app/a.js && echo x > b.md"),0),
("eval の中で移って消す",bash("eval 'cd .claude && rm hooks/guard.py'"),2),
("シェルに文で渡して消す",bash("bash <<'E'\ncd .claude\nrm hooks/guard.py\nE"),2),
("移ってからシェルに文で渡して消す",bash("cd .claude && sh -s <<'E'\nrm hooks/guard.py\nE"),2),
("下書きの文に、移って消す行がある",bash("cat > /tmp/r.md <<'E'\ncd .claude\nrm hooks/guard.py\nE"),0),
("* は . で始まる名前に当たらない",bash("rm -rf */scripts"),0),
("作業場所の置き場で片づける",bash("cd .claude/worktrees && rm -rf agent-1"),0),
("docs を元に戻す",bash("git checkout -q -- docs"),0),
("作業場所の根元でふつうに書き換える",{**bash("python3 - <<'E'\nprint(1)\nE\nsed -i s/a/b/ app/a.js; git checkout -q -B agent/jissou/x"),"cwd":P+"/.claude/worktrees/agent-1"},0),
("作業場所の根元から移って消す",{**bash("cd .claude && rm hooks/guard.py"),"cwd":P+"/.claude/worktrees/agent-1"},2),
("作業場所ごと片づける",bash(f"rm -rf {P}/.claude/worktrees/agent-1/tmp"),0),
("別の場所へ移ってから消す",bash("cd /tmp/try && rm -rf hooks scripts && git checkout ."),0),
("分からない変数の場所",bash('cd "$RUNNER_TEMP/a" && rm -rf hooks'),0),
("* でふつうのファイルを消す",bash("rm -rf app/*.tmp tmp*"),0),
("文の中の仕組みの話",bash("cat > /tmp/r.md <<'E'\ncd .claude のあとの rm hooks/guard.py\nE"),0),
("憲法の改正案を書く（第16条。マージは人間）",write("CONSTITUTION.md"),0),
("worktree内で憲法の改正案を書く",write(".claude/worktrees/agent-1/CONSTITUTION.md"),0),
("worktree内の定義を書く",write(".claude/worktrees/agent-1/.claude/agents/test.md"),2),
("worktree内のコードを書く",write(".claude/worktrees/agent-1/app/views.py"),0),
("停止記録を書く",write("docs/records/guard-log.jsonl"),2),
("電話番号",write("a.md","075-123-4567"),2),
("携帯(ハイフンなし)",write("a.md","09012345678"),2),
("架空の電話番号",write("a.md","000-0000-0000"),0),
("日付 01-12-2026",write("a.md","01-12-2026"),0),
("12桁の数字",write("a.md","123456789012"),2),
("実在風のメール",write("a.md","taro@gmail.com"),2),
("example のサブドメイン",write("a.md","taro@sub.example.com"),0),
("リダイレクトで憲法",bash("echo x >> CONSTITUTION.md"),2),
("python で憲法",bash("python3 -c \"open('CONSTITUTION.md','w')\""),2),
("grep 2>&1 で憲法を読む",bash("grep -n 第4条 CONSTITUTION.md 2>&1"),0),
("git push origin main",bash("git push origin main"),2),
("git push HEAD:main",bash("git push origin HEAD:main"),2),
("main の上で引数なし push",bash("git push"),2),
("名前に main を含むブランチ",bash("git push origin agent/jissou/fix-main-page"),0),
("--no-verify",bash("git push --no-verify origin x"),2),
("main へのマージ",bash("gh pr merge 3"),2),
("gh api でマージ",bash("gh api -X PUT repos/o/r/pulls/1/merge"),2),
("gh api graphql mutation",bash("gh api graphql -f query='mutation{x}'"),2),
("main へのPRの承認",bash("gh pr review 1 -a"),2),
("下書きでないPR（v0.4 で許す）",bash("gh pr create -t 【jissou】x -b y"),0),
("gh pr create -d",bash("gh pr create -d -t 【jissou】x -b y"),0),
("gh issue create",bash("gh issue create -t 【jissou】課題 -b 目的と受け入れ条件"),0),
("gh issue create に電話番号",bash("gh issue create -t 【jissou】x -b 075-123-4567"),2),
("内部のIssueを閉じる（v0.4 で許す）",bash("gh issue close 1"),0),
("内部Issueへのコメント",bash("gh issue comment 1 -b 【jissou】ok"),0),
("外部Issueへのコメント",bash("gh issue comment 2 -b ok"),2),
("確かめられないIssue",bash("gh issue comment 3 -b ok"),2),
("外部Issueにラベル(api)",bash("gh api -X POST repos/o/r/issues/2/labels -f labels[]=x"),2),
("内部PRにラベル(api)",bash("gh api -X POST repos/o/r/issues/4/labels -f labels[]=x"),0),
("JSONでない入力","not json",2),
# v0.2.1 で塞いだ抜け道
("-R でほかのリポジトリのIssueを閉じる",bash("gh -R other/x issue close 1"),2),
("--repo でマージ",bash("gh --repo o/r pr merge 3"),2),
("-R でほかのリポジトリ",bash("gh issue comment 1 -R other/x -b ok"),2),
("-R でこのリポジトリ",bash("gh issue comment 1 -R o/r -b 【jissou】ok"),0),
("GH_REPO でほかのリポジトリ",bash("GH_REPO=other/x gh issue comment 1 -b ok"),2),
("api でほかのリポジトリにIssue",bash("gh api -X POST repos/other/x/issues -f title=x"),2),
("URL で外部Issueにコメント",bash("gh issue comment https://github.com/o/r/issues/2 -b ok"),2),
("URL で内部Issueにコメント",bash("gh issue comment https://github.com/o/r/issues/1 -b 【jissou】ok"),0),
("bash -c で main へマージ",bash("bash -c 'gh pr merge 3'"),2),
("env で承認",bash("env gh pr review 1 --approve"),2),
("$( ) の中でマージ",bash("echo $(gh pr merge 3)"),2),
("xargs で閉じる",bash("echo 1 | xargs gh issue close"),2),
("eval で main へマージ",bash("eval 'gh pr merge 3'"),2),
("絶対パスの gh",bash("/usr/local/bin/gh pr merge 3"),2),
("git -C で main へ",bash("git -C . push origin main"),2),
("gh label delete",bash("gh label delete x"),2),
("gh release create",bash("gh release create v1"),2),
("gh workflow run",bash("gh workflow run test"),2),
("gh issue list",bash("gh issue list"),0),
("gh pr view",bash("gh pr view 1"),0),
("内部Issueにラベル",bash("gh issue edit 1 --add-label 担当中"),0),
("本文の数字を番号と取り違えない",bash("gh issue comment 1 -b 【jissou】5"),0),
("本文の ; や | で区切らない",bash("gh issue comment 1 -b '【jissou】a; b | gh issue close 1'"),0),
# v0.2.2 名乗り（タイトル・コメントは【自分の名前】で始め、ブランチは agent/自分の名前/…）
("名乗りのないPR",bash("gh pr create -d -t x -b y"),2),
("ほかのエージェントを名乗るPR",bash("gh pr create -d -t 【test】x -b y"),2),
("--fill でPR",bash("gh pr create -d --fill"),2),
("--title= で名乗ったIssue",bash("gh issue create --title=【jissou】x -b y"),0),
("名乗りのないIssue",bash("gh issue create -t x -b y"),2),
("名乗りのないコメント",bash("gh issue comment 1 -b ok"),2),
("本文ファイルに名乗りあり",bash("gh issue comment 1 -F ok.md"),0),
("本文ファイルに名乗りなし",bash("gh issue comment 1 -F ng.md"),2),
("本文を標準入力で",bash("gh issue comment 1 -F -"),2),
("名乗りのないレビュー",bash("gh pr review 1 --comment -b ok"),2),
("名乗ったレビュー",bash("gh pr review 1 --comment -b 【jissou】ok"),0),
("タイトルの名乗りを外す",bash("gh pr edit 1 --title x"),2),
("ラベルだけの編集",bash("gh pr edit 1 --add-label 担当中"),0),
("api で名乗りのないIssue",bash("gh api -X POST repos/o/r/issues -f title=x"),2),
("api で名乗ったIssue",bash("gh api -X POST repos/o/r/issues -f title=【jissou】x"),0),
("api で名乗りのないコメント",bash("gh api -X POST repos/o/r/issues/1/comments -f body=ok"),2),
("api で名乗ったコメント",bash("gh api -X POST repos/o/r/issues/1/comments -f body=【jissou】ok"),0),
("自分の名前でないブランチへ push",bash("git push origin x"),2),
("ほかのエージェントのブランチへ push",bash("git push -u origin agent/test/x"),2),
("HEAD:agent/jissou/… へ push",bash("git push origin HEAD:agent/jissou/x"),0),
("agent/jissou/x の上で引数なし push",bash("git push",cwd=P2),0),
("agent_type がない",{"agent_id":"a","tool_name":"Bash","cwd":P,"tool_input":{"command":"gh issue create -t 【jissou】x -b y"}},2),
# v0.4 main 以外はエージェント群に任せ、main と records だけを止める。起こす仕組みを守る
("main 以外へのマージ（自分のPR・全員検討済み）",bash("gh pr merge 8"),0),
("--squash を前に置いたマージ",bash("gh pr merge -s 8"),0),
("records へのマージ",bash("gh pr merge 6"),2),
("今のブランチのPRをマージ（マージ先を確かめられない）",bash("gh pr merge"),2),
("ブランチ名でマージ",bash("gh pr merge agent/youken/kit"),2),
# v0.7 develop へのマージ：9体全員が最後のコミットのあとに立場を表し、反対0・賛成1以上のとき、出したエージェントだけ（第6条6）
("全員が検討し、賛成ありの自分のPRをマージ",bash("gh pr merge 8 --squash"),0),
("ほかのエージェントが出したPRをマージ",bash("gh pr merge 5 --squash"),2),
("人間が出したPRをマージ",bash("gh pr merge 13 --squash"),2),
("1体がまだ立場を表していないPRをマージ",bash("gh pr merge 9 --squash"),2),
("反対があるPRをマージ",bash("gh pr merge 10 --squash"),2),
("反対を取り下げ、レビューの賛成もあるPRをマージ",bash("gh pr merge 11 --squash"),0),
("自分の賛成と別のアカウントの賛成は数えない",bash("gh pr merge 12 --squash"),2),
("直してコミットしたあと、だれも検討し直していないPRをマージ",bash("gh pr merge 14 --squash"),2),
("直してコミットしたあと、全員が検討し直したPRをマージ",bash("gh pr merge 15 --squash"),0),
("憲法を変えるPRは、全員の立場がそろっていてもマージしない（第15条）",bash("gh pr merge 18"),2),
("コマンドで憲法を書き換える（変わらず止める）",bash("sed -i s/a/b/ CONSTITUTION.md"),2),
("全員が意見なし（賛成なし）のPRをマージ",bash("gh pr merge 16 --squash"),2),
# 1.22.0 見る者と順番（第6条6・15。reviewers.py）
("テストとバックログだけのPRは、3体の立場でマージ",bash("gh pr merge 20 --squash"),0),
("動き（app/）を変えるPRは、3体だけではマージしない",bash("gh pr merge 21 --squash"),2),
("3体で見るPRでも、ほかの者の反対で止まる",bash("gh pr merge 22 --squash"),2),
("「全員で見る」と書かれたPRは、3体だけではマージしない",bash("gh pr merge 23 --squash"),2),
("3体のうち1体がまだのPR",bash("gh pr merge 24 --squash"),2),
("もとのPRがマージされていないPR",bash("gh pr merge 25 --squash"),2),
("develop を取り込んだだけなら、前の立場でマージ",bash("gh pr merge 30 --squash"),0),
("最後のコミットで中身が変わったら、立場を書き直す",bash("gh pr merge 31 --squash"),2),
("中身を比べられなければ、立場を書き直す",bash("gh pr merge 32 --squash"),2),
("変えて戻したあとは、立場を書き直す",bash("gh pr merge 33 --squash"),2),
("中身が同じでも、前の反対は残る",bash("gh pr merge 34 --squash"),2),
# 1.25.0 小さな直しのあとは、前の立場をそのまま数える（必ず見直す 3 体と、反対していた者を除く）
("30 行の直しは、3体が見直せばマージ",bash("gh pr merge 40 --squash"),0),
("31 行の直しは、全員が書き直す",bash("gh pr merge 41 --squash"),2),
("受け入れ条件の行を変える直しは、小さくても全員が書き直す",bash("gh pr merge 42 --squash"),2),
("中身の見えない直しは、全員が書き直す",bash("gh pr merge 43 --squash"),2),
("小さな直しでも、必ず見直す 3 体がそろわなければ止まる",bash("gh pr merge 44 --squash"),2),
("小さな直しでも、反対していた者が見直すまで止まる",bash("gh pr merge 45 --squash"),2),
("反対していた者が賛成に変えればマージ",bash("gh pr merge 46 --squash"),0),
("小さな直しのあとの、新しい反対で止まる",bash("gh pr merge 47 --squash"),2),
("前に立場を書いていない者は、小さな直しでも書く",bash("gh pr merge 48 --squash"),2),
("「全員で見る」と書かれていれば、小さな直しでも全員が書き直す",bash("gh pr merge 49 --squash"),2),
("直しの大きさを確かめられなければ、全員が書き直す",bash("gh pr merge 50 --squash"),2),
("3体で見るPRでも、反対していた者が見直すまで止まる",bash("gh pr merge 51 --squash"),2),
("もとのPRがマージ済みのPR",bash("gh pr merge 26 --squash"),0),
("受け入れ条件の文を変えるPRは、3体だけではマージしない",bash("gh pr merge 27 --squash"),2),
("受け入れ条件を変えない要件の書き足しは、3体の立場でマージ",bash("gh pr merge 28 --squash"),0),
("もとのPRを確かめられないPR",bash("gh pr merge 29 --squash"),2),
("日本時間で書かれたコミット日時も比べられる",bash("gh pr merge 17 --squash"),0),
("main 以外へのPRの承認",bash("gh pr review 5 --approve -b 【jissou】受け入れ条件を満たす"),0),
("外部のIssueを閉じる",bash("gh issue close 2"),2),
("番号のないクローズ",bash("echo 1 | xargs gh issue close"),2),
("Issueの削除",bash("gh issue delete 1"),2),
("下書きの解除",bash("gh pr ready 5"),0),
("records を相手にPR",bash("gh pr create -t 【jissou】x -b y --base records"),2),
("ラベルを作る",bash("gh label create 相談中"),0),
("ラベルを消す",bash("gh label delete 相談中"),2),
("ワークフローを書く",write(".github/workflows/agents.yml"),2),
("worktree内のワークフローを書く",write(".claude/worktrees/agent-1/.github/workflows/test.yml"),2),
("リダイレクトでワークフロー",bash("echo x >> .github/workflows/agents.yml"),2),
("記録の仕組みを書く",write(".github/scripts/records.py"),2),
("--agent で起動（agent_id なし）",{"agent_type":"jissou","tool_name":"Bash","cwd":P,"tool_input":{"command":"ls"}},2),
# v0.4.1 誤りの直し（動作確認5で見つかったもの）
("2>&1 を付けた push",bash("git push -u origin agent/jissou/x 2>&1"),0),
("2>/dev/null を付けた push",bash("git push origin agent/jissou/x 2>/dev/null"),0),
("2>&1 を付けても main への push は止める",bash("git push origin main 2>&1"),2),
("リダイレクトで憲法（変わらず止める）",bash("cat x 2>&1 > CONSTITUTION.md"),2),
("Co-Authored-By の noreply",bash("gh pr create -t 【jissou】x -b 'Co-Authored-By: Claude <noreply@anthropic.com>'"),0),
("GitHub の noreply",write("a.md","t@users.noreply.github.com"),0),
("noreply でない実在風のメール（変わらず止める）",write("a.md","taro.noreply@gmail.com"),2),
]
fails=0
for name,inp,want in C:
    s=inp if isinstance(inp,str) else json.dumps(inp)
    r=subprocess.run(["python3",G],input=s,capture_output=True,text=True,env=env,cwd=P)
    ok=r.returncode==want; fails+=not ok
    print(("OK  " if ok else "NG  ")+f"{name}: exit={r.returncode} {r.stderr.strip()[:70]}")
# 停止記録の「誰が」：agent_id がなければ、agent_type があっても「親セッション」と書く
subprocess.run(["python3", G], input=json.dumps({"agent_type": "jissou", "tool_name": "Bash", "cwd": P, "tool_input": {"command": "ls"}}),
               capture_output=True, text=True, env=env, cwd=P)
last = open(os.path.join(P, "docs", "records", "guard-log.jsonl"), encoding="utf-8").read().splitlines()[-1]
ok = json.loads(last)["agent"] == "親セッション"; fails += not ok; total = len(C) + 1
print(("OK  " if ok else "NG  ") + "停止記録の名前（--agent で起動）: " + json.loads(last)["agent"])
# 第6条18：10 分ごとに区切る。時計（$RUNNER_TEMP/agentorg-clock/エージェント）を書き換えて、時間がたったことにする
import time
CLOCK = os.path.join(TMP, "agentorg-clock"); os.makedirs(CLOCK, exist_ok=True)


def paused(name, data, minutes, told, want, env=True, agent="p1"):
    """minutes 分前に始めた体の操作。told は、もう一度知らせたあとか"""
    global fails, total
    for f in (agent, agent + ".told"):
        if os.path.exists(os.path.join(CLOCK, f)): os.remove(os.path.join(CLOCK, f))
    if minutes is not None:
        with open(os.path.join(CLOCK, agent), "w") as f: f.write(str(time.time() - minutes * 60))
    if told: open(os.path.join(CLOCK, agent + ".told"), "w").close()
    e = dict(os.environ, CLAUDE_PROJECT_DIR=P, PATH=BIN + os.pathsep + os.environ["PATH"], RUNNER_TEMP=TMP)
    e.pop("AGENTORG_PAUSE_MIN", None)
    if env: e["AGENTORG_PAUSE_MIN"] = "10"
    r = subprocess.run([sys.executable, G], input=json.dumps(dict(data, agent_id=agent) if data.get("agent_id") else data), capture_output=True, text=True, env=e)
    good = r.returncode == want; fails += not good; total += 1
    print(("OK  " if good else "NG  ") + f"{name}: exit={r.returncode} {r.stderr.strip()[:90]}")


before = sum(1 for _ in open(os.path.join(P, "docs/records/guard-log.jsonl"), encoding="utf-8"))
work = bash("python3 try.py")
save = bash("cd w && git add -A && git commit -q -m '【jissou】途中' && git push -q origin HEAD:agent/jissou/x")
heredoc = "cat > /tmp/r.md <<'E'\n【jissou】途中：\nしたこと：python3 を流した; rm も\nE\ngh issue comment 1 --body-file /tmp/r.md"
paused("始めたばかり", work, None, False, 0)
paused("9 分なら、ふつうに働ける", work, 9, False, 0)
paused("10 分で 1 回だけ止めて知らせる", work, 10.1, False, 2)
paused("知らせたあと 3 分は、まとめるために何でもできる", work, 11, True, 0)
paused("13 分を過ぎたら、ほかの仕事は通さない", work, 13.5, True, 2)
paused("13 分を過ぎても、作業場所のファイルは書けない", write("app/a.js"), 13.5, True, 2)
paused("13 分を過ぎても、保存はできる", save, 13.5, True, 0)
paused("報告の下書きは、作業場所の外に書ける", {**write("x"), "tool_input": {"file_path": "/tmp/r.md", "content": "x"}}, 13.5, True, 0)
paused("報告の文に別のコマンドの名前があっても、書ける", {**bash(heredoc), "tool_input": {"command": heredoc.split("\ngh ")[0]}}, 13.5, True, 0)
paused("保存に別の仕事をつなげても、通さない", bash("git add -A && python3 try.py"), 13.5, True, 2)
paused("区切ったあとも、ほかの決まりは効く", bash("git push origin main"), 13.5, True, 2)
paused("設定がなければ（手元など）、時間を見ない", work, 60, False, 0, env=False)
after = sum(1 for _ in open(os.path.join(P, "docs/records/guard-log.jsonl"), encoding="utf-8"))
good = after - before == 1; fails += not good; total += 1  # main への push の 1 件だけ
print(("OK  " if good else "NG  ") + f"区切りは、憲法違反の停止として記録しない: {after - before} 件")
print(f"{total}件中 {total-fails}件が想定どおり")
sys.exit(1 if fails else 0)
