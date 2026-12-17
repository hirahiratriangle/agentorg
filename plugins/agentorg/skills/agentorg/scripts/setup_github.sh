#!/bin/sh
# アプリのリポジトリに、エージェント部隊が動くための GitHub の準備をする（トークンと Secrets のほか全部）。
#
#   sh setup_github.sh <持ち主/リポジトリ名>
#
# 持ち主（admin）の gh で流す。一式を main に入れたあと（test.yml が main にあること）に流す。
# 何度流してもよい（あるものは作り直さず、そのまま知らせる）。
#
# するもの：
#   1. ラベル：担当中・停止中・意見割れ・エージェント起票・人間への問い・受け入れ待ち
#   2. develop ブランチ（main から）
#   3. ルールセット
#      main    ：PR 必須・承認1件・test 必須・削除と強制 push の禁止。Repository admin の例外（PR のときだけ）
#      develop ：PR 必須・test 必須・削除と強制 push の禁止。例外なし
#   4. 止めるスイッチ AGENTS_ENABLED=false
#   5. Actions の方針：agents.yml だけに issues・issue_comment・pull_request_target・schedule・workflow_dispatch を許す
#   6. 会話の記録（開発ログ）の非公開リポジトリ <リポジトリ名>-records と、変数 RECORDS_REPO
#      （公開リポジトリでは、GitHub が既定で pull_request_target を止めているため）
#
# しないもの（値をチャットや画面に出さないため、人間が references/setup.md の手順で行う）：
#   エージェント用のトークン（fine-grained）と Claude の契約のトークンを作り、Secrets に入れる
set -eu
R="${1:?持ち主/リポジトリ名を渡す（例：your-account/kakeibo）}"

say() { printf '%s\n' "$*"; }

say "== $R"
VIS=$(gh api "repos/$R" --jq .visibility)
[ "$VIS" = public ] || say "注意：$R は $VIS。個人の無料プランでは、非公開のリポジトリにルールセットを掛けられない（3 が失敗する）"
gh api "repos/$R/contents/.github/workflows/test.yml" --silent 2>/dev/null \
  || { say "main に .github/workflows/test.yml がない。一式を main に入れてから流す"; exit 1; }

say "-- 1. ラベル"
for l in 担当中 停止中 意見割れ エージェント起票 人間への問い 受け入れ待ち; do
  if gh label create "$l" -R "$R" >/dev/null 2>&1; then say "作った：$l"; else say "あった：$l"; fi
done

say "-- 2. develop ブランチ"
if gh api "repos/$R/git/ref/heads/develop" --silent 2>/dev/null; then
  say "あった：develop"
else
  SHA=$(gh api "repos/$R/git/ref/heads/main" --jq .object.sha)
  gh api -X POST "repos/$R/git/refs" -f ref=refs/heads/develop -f sha="$SHA" --silent
  say "作った：develop（main の ${SHA%"${SHA#???????}"} から）"
fi

say "-- 3. ルールセット"
ruleset() { # 名前 JSON
  if gh api "repos/$R/rulesets" --jq '.[].name' | grep -qx "$1"; then
    say "あった：$1（中身は変えていない。変えるなら画面で）"
  else
    printf '%s' "$2" | gh api -X POST "repos/$R/rulesets" --input - --silent
    say "作った：$1"
  fi
}
TEST='{"type": "required_status_checks", "parameters": {"strict_required_status_checks_policy": false, "required_status_checks": [{"context": "test"}]}}'
ruleset "main を守る" "{
  \"name\": \"main を守る\", \"target\": \"branch\", \"enforcement\": \"active\",
  \"conditions\": {\"ref_name\": {\"include\": [\"refs/heads/main\"], \"exclude\": []}},
  \"bypass_actors\": [{\"actor_id\": 5, \"actor_type\": \"RepositoryRole\", \"bypass_mode\": \"pull_request\"}],
  \"rules\": [{\"type\": \"deletion\"}, {\"type\": \"non_fast_forward\"},
             {\"type\": \"pull_request\", \"parameters\": {\"required_approving_review_count\": 1, \"dismiss_stale_reviews_on_push\": false,
               \"require_code_owner_review\": false, \"require_last_push_approval\": false, \"required_review_thread_resolution\": false}},
             $TEST]}"
ruleset "develop を守る" "{
  \"name\": \"develop を守る\", \"target\": \"branch\", \"enforcement\": \"active\",
  \"conditions\": {\"ref_name\": {\"include\": [\"refs/heads/develop\"], \"exclude\": []}},
  \"bypass_actors\": [],
  \"rules\": [{\"type\": \"deletion\"}, {\"type\": \"non_fast_forward\"},
             {\"type\": \"pull_request\", \"parameters\": {\"required_approving_review_count\": 0, \"dismiss_stale_reviews_on_push\": false,
               \"require_code_owner_review\": false, \"require_last_push_approval\": false, \"required_review_thread_resolution\": false}},
             $TEST]}"

say "-- 4. 止めるスイッチ"
if gh variable list -R "$R" --json name --jq '.[].name' | grep -qx AGENTS_ENABLED; then
  say "あった：AGENTS_ENABLED（値は変えていない）"
else
  gh variable set AGENTS_ENABLED -R "$R" --body false
  say "作った：AGENTS_ENABLED=false"
fi

say "-- 5. Actions の方針"
if gh api "repos/$R/actions/policies" --jq '.policies[]?.name' 2>/dev/null | grep -qx "agents.yml に出来事を許す"; then
  say "あった：agents.yml に出来事を許す"
else
  gh api -X POST "repos/$R/actions/policies" --input - --silent <<'JSON'
{"name": "agents.yml に出来事を許す", "enforcement": "active",
 "conditions": {"workflow_path": {"include": [".github/workflows/agents.yml"], "exclude": []}},
 "rules": [{"type": "restrict_action_events",
            "parameters": {"allowed_events": ["issues", "issue_comment", "pull_request_target", "schedule", "workflow_dispatch"]}}]}
JSON
  say "作った：agents.yml に出来事を許す"
fi

say "-- 6. 会話の記録（開発ログ）の非公開の置き場"
# 公開の records ブランチには会話の記録を残さない。アプリごとの非公開リポジトリ <リポジトリ名>-records に残す
P="${R}-records"
if gh repo view "$P" --json name >/dev/null 2>&1; then
  say "あった：$P"
else
  gh repo create "$P" --private --description "$R のエージェント部隊の会話の記録（開発ログ。非公開）" >/dev/null
  say "作った：$P（非公開）"
fi
if gh variable list -R "$R" --json name --jq '.[].name' | grep -qx RECORDS_REPO; then
  say "あった：RECORDS_REPO"
else
  gh variable set RECORDS_REPO -R "$R" --body "$P"
  say "作った：RECORDS_REPO=$P"
fi

say "== 済んだ。残りはトークンと Secrets（references/setup.md の 2〜4）"
for s in AGENTS_GH_TOKEN CLAUDE_CODE_OAUTH_TOKEN RECORDS_TOKEN; do
  if gh secret list -R "$R" --json name --jq '.[].name' | grep -qx "$s"; then say "Secrets にある：$s"; else say "Secrets にない：$s"; fi
done
