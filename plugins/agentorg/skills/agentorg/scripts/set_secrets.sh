#!/bin/sh
# エージェント用の GitHub のトークンと Claude の契約のトークンを、キーチェーンからアプリのリポジトリの Secrets に入れる。
# 値は画面にもチャットにも出さない（references/setup.md の 3・4 をまとめたもの）。macOS のキーチェーンを使う。
#
#   sh set_secrets.sh <持ち主/リポジトリ名>
#
# 1. キーチェーンに agentorg-agents（エージェント用の fine-grained token）がなければ、クリップボードから保管する。
#    先に、github.com のトークンの横のコピーボタンで、トークンだけをコピーしておく。保管したらクリップボードを空にする
# 2. 2 つのトークンの形だけを確かめる（github_pat_ と sk-ant-oat）。中身は出さない
# 3. エージェント用のトークンで、Issue が読めること・Webhook の設定が 403 になること（権限が絞れていること）を確かめる
# 4. Secrets の AGENTS_GH_TOKEN と CLAUDE_CODE_OAUTH_TOKEN に入れる
# 5. キーチェーンに agentorg-records（会話の記録の非公開リポジトリ <リポジトリ名>-records だけに Contents の読み書きを
#    許したトークン）があれば、Secrets の RECORDS_TOKEN に入れる。エージェント用とは別のトークンにする（エージェントに渡さないため）
set -eu
R=${1:?使い方: sh set_secrets.sh <持ち主/リポジトリ名>}
# キーチェーンの項目に付ける名前。使う人の gh のアカウント（なければ agentorg）
ACCOUNT=$(gh api user --jq .login 2>/dev/null || echo agentorg)

if ! security find-generic-password -s agentorg-agents >/dev/null 2>&1; then
  T=$(pbpaste | tr -d '[:space:]')
  case "$T" in
    github_pat_*) ;;
    *) echo "クリップボードの中身が github_pat_ で始まっていません。トークンの横のコピーボタンでコピーし直してください。" >&2; exit 1 ;;
  esac
  security add-generic-password -a "$ACCOUNT" -s agentorg-agents -w "$T"
  T=
  pbcopy < /dev/null
  echo "保管した：agentorg-agents（クリップボードは空にした）"
else
  echo "あった：agentorg-agents"
fi
if ! security find-generic-password -s agentorg-claude >/dev/null 2>&1; then
  echo "キーチェーンに agentorg-claude がありません。claude setup-token で作り、references/setup.md の 4 の手順で保管してください。" >&2
  exit 1
fi

case "$(security find-generic-password -s agentorg-agents -w)" in github_pat_*) echo "形はよい：agentorg-agents" ;; *) echo "agentorg-agents の形が違う" >&2; exit 1 ;; esac
case "$(security find-generic-password -s agentorg-claude -w)" in sk-ant-oat*) echo "形はよい：agentorg-claude" ;; *) echo "agentorg-claude の形が違う" >&2; exit 1 ;; esac

issues=$(GH_TOKEN=$(security find-generic-password -s agentorg-agents -w) gh api "repos/$R/issues?per_page=1" -i 2>&1 | head -1 || true)
hooks=$(GH_TOKEN=$(security find-generic-password -s agentorg-agents -w) gh api "repos/$R/hooks" -i 2>&1 | head -1 || true)
echo "Issue を読む：$issues"
echo "Webhook の設定（403 なら権限が絞れている）：$hooks"
case "$issues" in *200*) ;; *) echo "エージェント用のトークンで $R の Issue を読めません。Repository access に $R が入っているか確かめてください。" >&2; exit 1 ;; esac

security find-generic-password -s agentorg-agents -w | gh secret set AGENTS_GH_TOKEN -R "$R"
security find-generic-password -s agentorg-claude -w | gh secret set CLAUDE_CODE_OAUTH_TOKEN -R "$R"
if security find-generic-password -s agentorg-records >/dev/null 2>&1; then
  case "$(security find-generic-password -s agentorg-records -w)" in github_pat_*) ;; *) echo "agentorg-records の形が違う" >&2; exit 1 ;; esac
  security find-generic-password -s agentorg-records -w | gh secret set RECORDS_TOKEN -R "$R"
else
  echo "キーチェーンに agentorg-records がないので、会話の記録（開発ログ）は残さない（references/setup.md の 5）"
fi
gh secret list -R "$R"
echo "済んだ：$R の Secrets に入れた"
