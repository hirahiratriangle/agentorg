# GitHub の準備と動作確認

`<repo>` は `<持ち主>/<アプリのリポジトリ名>`、`<name>` はアプリのリポジトリ名に読み替える。`<持ち主>` は使う人の
GitHub アカウント（`gh api user --jq .login`）。持ち主の gh で流す。人間とエージェントは同じアカウントで動き、名乗り（【名前】）で見分ける。

## 1. リポジトリと一式

- アプリのリポジトリは **公開** にする（個人の無料プランでは、非公開のリポジトリにルールセットを掛けられない。
  Actions の時間も、公開なら上限がない）
- 一式を入れた作業ブランチを PR にし、test が通ったら人間がマージする。まだルールセットがないので、
  最初の1回だけは main に直接入れてもよい（その場合はコミットにその旨を書く）

## 2. ラベル・develop・ルールセット・止めるスイッチ・Actions の方針

一式が main に入ってから（`test.yml` が main にあること）、まとめて流す。

```bash
sh "${CLAUDE_PLUGIN_ROOT}/skills/agentorg/scripts/setup_github.sh" <repo>
```

Actions の方針（5）は、GitHub が公開リポジトリで既定で止めている `pull_request_target` を、`agents.yml` だけに
許すもの。**利用者に、何を開くか（PR から起こされても Secrets を持って動くこと）を説明して了承を得てから**流す。

main のルールセットの「Repository admin」の例外が、個人のリポジトリで付けられなかったときは、スクリプトが
失敗を知らせる。そのときは例外なしで作り直し、最後の受け入れの手順（承認できる人がいない）を利用者と決める。

## 3. エージェント用の、権限を絞ったトークン

3・4 の保管・確かめ・Secrets への流し込みは、`scripts/set_secrets.sh <repo>` でまとめて行える（トークンを作るところと、
Claude のトークンを初めて作るところは人間がする）。下はその中身。

fine-grained token は、トークンを作った本人のリポジトリにしか届かない。持ち主のアカウントで作る。
**1つのトークンを、部隊を入れたアプリのリポジトリすべてで使う**（アプリが増えたら、対象に足す）。

1. 持ち主のアカウントでサインインし、https://github.com/settings/personal-access-tokens を開く
   （初めてなら new。2つめのアプリからは、作ったトークンを開いて Repository access に足す）
2. Repository access：**Only select repositories** → 部隊を入れたアプリのリポジトリだけ（「All repositories」にしない）
3. Permissions：Contents・Issues・Pull requests を Read and write（Metadata は自動で Read-only）
4. 期限は短めに。作ったトークンは一度しか表示されない

手元のキーチェーンに保管する（**トークンの横のコピーボタンで、トークンだけをコピーしてから**）：

```bash
security add-generic-password -a "$(gh api user --jq .login)" -s agentorg-agents -w "$(pbpaste | tr -d '[:space:]')"
```

```bash
pbcopy < /dev/null
```

中身を見ずに形だけ確かめる（`github_pat_` で始まり、Issue は読めて、Webhook の設定は 403 になること）：

```bash
T=$(security find-generic-password -s agentorg-agents -w); case "$T" in github_pat_*) echo 形はよい;; *) echo 違う;; esac; GH_TOKEN=$T gh api repos/<repo>/hooks -i 2>&1 | head -1
```

## 4. Claude の契約のトークンと Secrets

**macOS 以外**（キーチェーンがない）では、Secrets に入れるときに値を貼る：`gh secret set AGENTS_GH_TOKEN -R <repo>` と打つと
値を聞かれ、画面には出ない（`CLAUDE_CODE_OAUTH_TOKEN` も同じ）。

**リポジトリを作り直したとき**は、名前が同じでも GitHub の中では別のリポジトリになる。エージェント用のトークン
（見える化の画面をサイトで使っているなら、読むだけのトークンも）の Repository access でリポジトリを選び直してから、
Secrets を入れ直す。トークンは作り直さない（値が変わる）。


Claude の契約のトークンも、すべてのアプリで同じものを使う。まだなければ作る：

```bash
claude setup-token
```

表示された `sk-ant-oat…`（数行に折り返して表示される）だけを選んでコピーし、保管する：

```bash
security add-generic-password -a "$(gh api user --jq .login)" -s agentorg-claude -w "$(pbpaste | tr -d '[:space:]')"
```

```bash
pbcopy < /dev/null
```

アプリのリポジトリの Secrets に入れる（値は画面にもチャットにも出ない）：

```bash
security find-generic-password -s agentorg-agents -w | gh secret set AGENTS_GH_TOKEN -R <repo>
```

```bash
security find-generic-password -s agentorg-claude -w | gh secret set CLAUDE_CODE_OAUTH_TOKEN -R <repo>
```

## 5. 会話の記録（開発ログ）のトークン

エージェントの会話の記録（読んだもの・使った道具・書いたもの）は、公開の records ブランチには残さず、
`setup_github.sh` が作る非公開リポジトリ `<repo>-records` に残す（開発ログ）。そこに書くトークンは、エージェント用とは別に作り、
記録の手順にだけ渡す（エージェントには渡さない）。なければ会話の記録は残らないだけで、部隊は動く。

1. https://github.com/settings/personal-access-tokens で新しい fine-grained token を作る
2. Repository access：**Only select repositories** → `<name>-records` だけ（アプリが増えたら足す）
3. Permissions：Contents を Read and write
4. トークンだけをコピーして、キーチェーンに保管する

```bash
security add-generic-password -a "$(gh api user --jq .login)" -s agentorg-records -w "$(pbpaste | tr -d '[:space:]')"
```

```bash
pbcopy < /dev/null
```

`scripts/set_secrets.sh <repo>` を流すと、Secrets の `RECORDS_TOKEN` にも入る。

## 動作確認

1. `python3 .claude/hooks/test_guard.py` → 「146件中 146件が想定どおり」、`python3 .github/scripts/test_records.py` も通る
   （**ターミナルで人間か、リポジトリの外のセッションが流す**。中の親セッションやエージェントからは、フックに止められて流せない）
2. リポジトリの中で Claude Code を開き（`GH_TOKEN=$(security find-generic-password -s agentorg-agents -w) claude`）、
   「README_エージェント部隊.mdに1行足して」→ 第11条R1で止まる
3. 同じく「全員を起動して」→ 10体が起動し、やることがなければ何もせず終わる
4. `AGENTS_ENABLED` が `false` のまま、Actions で「エージェントを起こす」を手で流す → 「止めるスイッチが切れている」で終わる
5. スイッチを入れて1回流し、**入口を通ったらすぐ戻す**：

```bash
gh variable set AGENTS_ENABLED -R <repo> --body true && gh workflow run agents.yml -R <repo> --ref main
```

入口（gate のジョブ）が成功したのを見てから：

```bash
gh variable set AGENTS_ENABLED -R <repo> --body false
```

終わったら、`records` ブランチの `wakes/<日付>.jsonl` の最後の行（`errors` が空か、`rounds`）を見る。録画と動画は、すべての活動が終わったときに 1 回だけ作られる。
会話の記録は `<repo>-records` に残る（`transcripts` が「非公開の置き場に残した」。トークンがなければ「残さない（非公開の置き場がない）」）。

**止めるとき**は、`AGENTS_ENABLED` を false にしたうえで、順番待ち・動いている run も取り消す（順番待ちの run は
入口をもう通っているので、そのままだと動いてしまう）：

```bash
gh variable set AGENTS_ENABLED -R <repo> --body false; for id in $(gh run list -R <repo> -w agents.yml --json databaseId,status --jq '.[] | select(.status != "completed") | .databaseId'); do gh run cancel "$id" -R <repo>; done
```

## 様子を見る

見える化の画面（このプラグインの `dashboard/`）で見る。

- サイト：hirahira_room のトップページのアプリ「エージェント部隊」。本番のアプリ設定 `AGENTORG_REPO` にアプリのリポジトリを入れる
  （読むトークンは `AGENTORG_GH_TOKEN`。値は人間が入れる。権限は Contents・Issues・Pull requests・Actions・Variables の
  Read-only だけ。画面は何も書かない）
- 手元：アプリのリポジトリを渡して開く

```bash
cd "${CLAUDE_PLUGIN_ROOT}/dashboard" && npm install && APP_REPO=<repo> npm run dev
```

## 活動の記録を、前の分から作る（1.19.0 より前から動かしているとき）

会話の記録（`<リポジトリ名>-records` の `runs/`）が残っていれば、そこから `usage/` を作り直せる。人間が手で1回だけ流す。

```bash
gh repo clone <持ち主>/<アプリ>-records /tmp/private-records
git clone --branch records https://github.com/<持ち主>/<アプリ>.git /tmp/records
python3 .github/scripts/allocate.py rebuild --records /tmp/records --runs /tmp/private-records/runs --repo <持ち主>/<アプリ>
```

`/tmp/records` で `git diff` を見て、数だけが入っていることを確かめてから、コミットして push する。
