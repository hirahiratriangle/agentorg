---
name: agentorg
description: hirahiraroom のエージェント部隊（憲法で統治された10体。エニアグラムの9タイプ＋ユーザー役）を、構築したいアプリのリポジトリに入れる・版を上げる。部隊はそのアプリのリポジトリで動く。人間は「作りたいものを渡す」「できあがったものを main に受け入れる」と止めるスイッチだけを担い、あとは GitHub Actions が全員を起こして、エージェント群が Issue と PR で相談しながら作り上げる。憲法・CLAUDE.md・10体の定義・違憲審査フック（guard.py）・起こす仕組み（agents.yml）・記録の仕組み（records ブランチ）・test.yml を置き、ラベル・develop・ルールセット・トークン・Secrets・Actions の方針・動作確認までを案内する。「エージェント部隊を入れて」「このアプリを部隊に作らせたい」「エージェント組織を入れて」「憲法でエージェントを統治したい」「10体のエージェント」「作りたいものを渡せば自動で作る仕組み」「エージェントに開発を任せたい」「agentorg を上げて」「部隊の版を上げて」と言われたら必ずこのスキルを使う。
---

# アプリのリポジトリにエージェント部隊を入れる

構築したいアプリのリポジトリに、**憲法で統治された、上下関係のない10体のエージェント部隊**を入れる。
部隊はそのリポジトリで動き、渡された「作りたいもの」をそこで作る。一式の元はこのプラグインに1か所だけあり、
アプリごとに入れて、版を上げる。アプリのリポジトリの持ち主は、このスキルを使う人の GitHub アカウント（以下 `<持ち主>`。
`gh api user --jq .login` で分かる）。人間とエージェントは、そのアカウントで動き、名乗り（【名前】）で見分ける。

**要るもの**：GitHub のアカウントと gh（ログイン済み）、Claude の契約（`claude setup-token` でトークンを作れるもの）、
Python 3、手元が macOS ならキーチェーン（トークンを画面に出さずに扱うため）。可視化ツールを手元で開くなら Node.js 20 以上。

hirahiraroom「実践：エージェント組織でアプリケーションを構築する」の一式。決まりの理由は `references/history.md`。

## 方針（これだけは崩さない）

**作りたいものを渡せば、あとはエージェント群が相談しながら自動で作り上げる。**

- 人間が関わるのは「作りたいものを渡す」「できあがったものを main に受け入れる」の2か所と、止めるスイッチだけ
- **筋書きを用意しない。** どのエージェントがどの順番で動くか、どう Issue に分けるか、どう相談するか、
  いつ何を develop に入れるかは、エージェント群が決める。このスキルが入れるのは、起こす・止める・守る・
  受け入れる・残す、の仕組みだけ。起動表・工程表・承認の段階などを足したくなったら、方針と食い違うことを
  利用者に伝えて判断を仰ぐ
- 守りは「文章（憲法・定義）」と「ハーネス（guard.py・ルールセット・権限を絞ったトークン）」の二重。
  文章だけで止めたつもりにならない

## 入るもの

| 置く場所 | 中身 |
|---|---|
| `CONSTITUTION.md` | 憲法 v1.0（全8章17条）。価値の優先順位・覆せない条項・組織・場・人間の役割・記録・改正 |
| `CLAUDE.md`・`AGENTS.md` | 憲法を読み込ませ、アプリの文脈と、親セッション（場）の決まりを書く |
| `.claude/agents/*.md` | 10体：chousei（調整・9）・kaizen（改善・7）・youken（要件・2）・jissou（実装・5）・test（テスト・6）・shugo（守護・1）・kiroku（記録・4）・seika（成果確認・3）・hantai（反対役・8）・riyousha（ユーザー・9タイプすべて） |
| `.claude/settings.json`・`.claude/hooks/guard.py`・`test_guard.py` | 違憲審査フックと、その確認（159件） |
| `.github/workflows/agents.yml`・`.github/scripts/moved.py`・`records.py`・`test_records.py` | 全員を起こす仕組み（往復つき）と、記録を `records` ブランチに残す仕組み |
| `.github/workflows/resume.yml`・`.github/scripts/resume.py`・`test_resume.py` | 起動が利用上限（5 時間・週）で終わったら、上限の戻る時刻まで Actions の中で待って、全員を起こし直す。定時の起動はない |
| `.github/scripts/todo.py`・`test_todo.py`・`test_flow.py` | 全員を起こす前に、LLM を使わずに「いまの状態とやること」を計算して渡す。憲法で決まった役目がすべて出るので、欄が「なし」の者はすぐ終わる |
| `.github/scripts/reviewers.py`・`test_reviewers.py` | PRを見る者（ふだんは9体。テストだけ・条件を変えない文書だけなら3体）と、先に入るべきPR（「もとのPR：#番号」）を見分ける |
| `.github/scripts/backlog.py`・`test_backlog.py`・`docs/backlog/TEMPLATE.md` | バックログ（受け入れ条件と実装・テストの対応表）と、その確かめ。条件が変わったのに実装とテストが古いままのところを見つけ、test.yml で止める（憲法第6条15） |
| `.github/scripts/allocate.py`・`test_allocate.py`・`docs/backlog/TEMPLATE-models.md` | 誰をどのモデル・どの考える深さで起こすかの割り当て。部隊が決めた重みと、人間が決めた枠（変数 `AGENTS_BUDGET`）から、数値最適化で計算する。使った量は `records` ブランチの `usage/` に残す（憲法第6条16） |
| `.github/scripts/screenshot.mjs` | 画面を撮る道具。エージェントが作った Web 画面を画像にして確かめる（Chrome・日本語の字体・puppeteer-core は agents.yml が用意する） |
| `.github/scripts/record.mjs` | 可視化ツールの録画。すべての活動が終わったときに 1 回、`records` ブランチの `snapshots/` に残す（`dashboard/` の `npm run build:recorder` で作る） |
| `.github/workflows/movie.yml`・`.github/scripts/finished.py`・`test_finished.py`・`film-data.mjs`・`movie.mjs`・`film/film.js` | すべての活動が終わったら（10体の宣言がそろい、chousei がそれを書き、部隊の PR が開いていないとき）、録画を残し、制作の様子を MP4 にしてリリース「制作の記録：#番号」に置く。画面は録画の再生と同じ（`film-data.mjs` は `npm run build:recorder`、`film/film.js` は `npm run build:film` で作る） |
| `.github/workflows/test.yml` | PR のたびに仕組みのテストと、アプリのテスト（ルートの `test.sh`）を流す。ルールセットが必須にするチェック「test」 |
| `README_エージェント部隊.md`・`docs/records/TEMPLATE.md` | 一式の説明と、運用記録のひな形 |
| `.claude/agentorg.json` | 入れたときの値と版（版を上げるときに使う） |

見える化の画面（可視化ツール）は、このプラグインの `dashboard/`（`${CLAUDE_PLUGIN_ROOT}/dashboard`）に、本体と並べて置く。アプリのリポジトリには入れない。

雛形は `assets/kit/`。`scripts/install.py` がアプリの名前などを入れてコピーする。コードは書き起こさない。
仕組みの考え方は `references/design.md`、つまずいたことは `references/pitfalls.md` にある。
**入れる前に `references/pitfalls.md` を読む**（どれも実際に起きて直したもの）。

## 先に確認する

1. **アプリのリポジトリか。** 利用者（`<持ち主>`）が持ち主の、**公開**リポジトリであること（トークンが届き、個人の無料プランでも
   ルールセットを掛けられるため）。なければ利用者と作る（`gh repo create <持ち主>/<名前> --public --add-readme --clone`）。
   本番に直接デプロイしているリポジトリや、`.gitignore` が `.claude/` を除いているリポジトリは
   向かない。違えば止めて利用者に伝える
2. **このセッションの置き場所。** 一式を入れたあとのリポジトリの中で Claude Code を開くと、そのセッションは
   「親セッション」になり、guard.py の第11条R1でファイルの編集もコマンドも止まる。**入れる作業は、
   リポジトリの外のセッションから絶対パスで行う**。利用者自身も、そのアプリで Claude Code を使って作業できなくなる
   （人がするのは渡す・受け入れる・止めるだけ）ことを伝える
3. **決めてもらう値**（分からなければ利用者に聞く）
   - リポジトリ（`<持ち主>/<名前>`）・アプリの正式名
   - 作るものを使う人（例：`家計をつける人`）
4. **既に入っていないか。** `CONSTITUTION.md` か `.claude/agents/` があれば、下の「版を上げる」へ

## 入れる

### 1. 雛形をコピーする（作業ブランチで）

```bash
python3 "${CLAUDE_PLUGIN_ROOT}/skills/agentorg/scripts/install.py" <リポジトリのルート> \
  --repo <持ち主>/<名前> --title "<正式名>" --users "<作るものを使う人>"
```

既に `CLAUDE.md`・`AGENTS.md`・`.github/workflows/test.yml` があると止まる。中身を一式のほうに移してから入れる。

### 2. アプリごとに書く

`【アプリごとに書く：…】` の印のところを、利用者と相談して書く。印の中の「例：」は書き方の見本（家計のアプリの場合）。

- `CONSTITUTION.md`：前文・第1条（目的）・第2条（作るものが使う人の判断を代わりにしない）・第4条2（使う人が
  決めるべきこと。**覆せない条項**なので、言葉を慎重に選ぶ）
- `CLAUDE.md`：「このアプリについて」（作るもの・方針・技術構成・今あるもの）と、ライセンス

技術構成が決まっていなければ「エージェント群が相談して決める」と書く（筋書きを用意しない）。
書き終えたら、書き残しがないかを確かめる（残っていれば終了コード 1）。

```bash
python3 "${CLAUDE_PLUGIN_ROOT}/skills/agentorg/scripts/install.py" --check <リポジトリのルート>
```

### 3. 確かめて、main に入れる

- `python3 .claude/hooks/test_guard.py` → 「159件中 159件が想定どおり」、`python3 .github/scripts/test_records.py` も通る
  （**ターミナルで人間か、リポジトリの外のセッションが流す**）
- コミットは中身ごとに分け、日本語で書く。PR を出し、test チェックを通して、人間が受け入れてマージする
  （憲法を含むので、マージは人間の役目）

### 4. GitHub の準備（持ち主がする。値はチャットに貼らない）

`references/setup.md` の手順で行う。ラベル・develop・ルールセット（main・develop）・止めるスイッチ・Actions の方針は
`scripts/setup_github.sh` がまとめて行う。トークン（エージェント用の fine-grained と Claude の契約のもの）と
Secrets は、値を画面に出さないよう、人間がキーチェーンから流し込む。Actions の方針は、何を開くかを説明して了承を得てから。

### 5. 動作確認

`references/setup.md` の「動作確認」を順に行う。最後は `AGENTS_ENABLED` を `true` にして手で1回流し、
**入口（gate）を通ったらすぐ `false` に戻す**（起こされたエージェントの出来事で次の起動が連鎖しないように）。
10体が起動したか、`records` ブランチに `wakes/`（止めた操作があれば `guard/`）が残ったか、`wakes/` の `errors` が空かを見る。

### 6. 渡す

人間が「作りたいもの」（目的・価値・制約）を Issue に書き（名乗りは付けない）、`AGENTS_ENABLED` を `true` にする。
あとはエージェント群に任せる。人間がするのは、main への PR を受け入れるか、理由を書いて受け入れないかだけ。
様子は見える化の画面（このプラグインの `dashboard/`）で見られる。手元で `APP_REPO=<持ち主>/<名前> npm run dev` して開く（`dashboard/README.md`）。

## 版を上げる

一式の改善は、このプラグインで行ってから各アプリに配る（アプリのリポジトリの中で直さない）。

```bash
python3 "${CLAUDE_PLUGIN_ROOT}/skills/agentorg/scripts/install.py" --upgrade <リポジトリのルート>
```

- 仕組みのファイル（`.claude/hooks/`・`settings.json`・`.github/workflows/`・`.github/scripts/`・バックログと運用記録のひな形。
  一覧は `scripts/install.py` の `MECHANISM`）は、この版のものに置き換わる
- アプリごとに書いたもの（憲法・CLAUDE.md・10体の定義・README）は変えず、この版の雛形と違うところを知らせる。
  読んで取り込むかを人間が決める（**憲法は人間だけが変える**）。取り込むなら、改正履歴に版・日付・理由を残す
- 前からある要件には、受け入れ条件ごとの「確かめ方：」を足す（ないと「test」のチェックが通らない。1.22.0 から）
- **版上げの PR は、止めるスイッチを切ってから出し、マージして develop に取り込んでから入れ直す。** 切らないと、PR のたびに
  10体が起きて読み、大きく使う。部隊が見ない分、出す前に、変わった仕組みを1回点検する（とくに、同じファイルに
  同時に書くところ・起こす条件・止まる条件。前に部隊が見つけた問題は、記録の書き込みのぶつかりだった）
- 上げたら、作業ブランチで PR にし、人間がマージする。動いている部隊は、main の定義で起こされる

## 一式そのものを直す

このプラグインのリポジトリ（`hirahiratriangle/agentorg`。直したい人は fork して）で、`assets/kit/` を直す。

- `todo.py`・憲法の進め方・受け持ちを変えたら、`test_flow.py`（欄だけを見て動く10体で、制作を最初から最後まで通す）に
  場面を足す。欄に出ない役目があると、だれも動かずに止まる
- 直したら `scripts/test_kit.sh` で、一時のリポジトリに入れて `--check`・`test_guard.py`・`test_records.py` が通るかを確かめる
- 憲法の改正は、`assets/kit/CONSTITUTION.md` の本文を直し、理由を `references/history.md` に残す
  （アプリごとの憲法の改正履歴には、各アプリで取り込むときに書く）
- 一式で画面が読むもの（定義・agentorg.json・records・書き出しの決まり）を変えたら、このプラグインの `dashboard/` も確かめる（`dashboard/README.md`）
- 版（`plugins/agentorg/.claude-plugin/plugin.json`）を上げる

## 必ず利用者に伝えること

- 人間の役割は3つ（渡す・受け入れる・止める）。途中には入らない。止まったまま・割れたままのものは、
  運用記録（kiroku）と `records` ブランチと見える化の画面で見る
- **トークンの値はチャットにも Issue にも貼らない。** キーチェーンから Secrets に流し込む（`scripts/set_secrets.sh`・`references/setup.md`）。
  トークンを作る・キーチェーンに保管する・Secrets に入れるのは人間の作業（Claude は値を扱わない）
- 起こす仕組みは Claude の契約の利用上限を、手元の Claude と、部隊を入れたほかのアプリと共有する。1日の回数の上限はなく、1回10体
  （往復で最大30体分）なので、上限に当たると起動の途中で止まり（`wakes/` の `errors` に残る）、
  上限が戻ると `resume.yml` が自動で起こし直す。戻ったばかりの分をまた部隊が使うので、手元で使いたいときはスイッチを切る。動かすアプリは
  `AGENTS_ENABLED` で絞る
- main のルールセットには「Repository admin」の例外がある。承認できる人がいないので、人間が最後の受け入れで
  使う。使ったらマージのコミットにその旨を書く
- `pull_request_target` を許すと、ワークフローは PR から起こされても Secrets を持って動く。`agents.yml` 自身は
  PR のコードを動かさないが、エージェントが内部の PR のブランチでテストを流すとそのコードは Secrets と同じ場所で動く
- アプリのテストは `test.sh` に書かれ、エージェントも書き換えられる。最後の受け入れでは、テストの中身も見る
- R2〜R4（親セッションが選ばない・まとめない・解釈しない）と、エージェントの役割の分担は、文章頼み。
  実際には親セッションがまとめてしまう（これまでの運用で毎回起きた）。それも記録の材料にする
