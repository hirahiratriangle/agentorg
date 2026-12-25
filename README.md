# agentorg：エージェント部隊

hirahiraroom の取り組み「実践：エージェント組織でアプリケーションを構築する」の、エージェント部隊の一式。
**構築したいアプリのリポジトリに部隊を入れると、そのリポジトリで部隊が動く。**
人間は「作りたいものを渡す」「できあがったものを main に受け入れる」と止めるスイッチだけを担い、
あとは GitHub Actions が全員を起こして、10体のエージェントが Issue と PR で相談しながら作り上げる。

Claude Code のプラグイン `agentorg` として、本体と可視化ツールをいっしょに配る。

| フォルダ | 中身 |
|---|---|
| `plugins/agentorg/skills/` | **本体**（スキル `agentorg`）。アプリのリポジトリに入れる一式（憲法・10体の定義・違憲審査フック・起こす仕組み・記録の仕組み）と、入れる・版を上げる道具 |
| `plugins/agentorg/dashboard/` | **可視化ツール**。部隊が動いているアプリのリポジトリを読み、エージェント群の動きを1枚の画面に出す（読むだけ）。途中の様子も、終わったあとの録画も再生できる。手順は [dashboard/README.md](plugins/agentorg/dashboard/README.md) |

## 試す

要るもの：GitHub のアカウントと [gh](https://cli.github.com/)（ログイン済み）、[Claude Code](https://claude.com/claude-code) と
Claude の契約（`claude setup-token` でトークンを作れるもの）、Python 3。手元が macOS なら、トークンはキーチェーンで扱う。
可視化ツールを開くなら Node.js 20 以上。

```bash
claude plugin marketplace add hirahiratriangle/agentorg
claude plugin install agentorg@hirahira
```

1. 部隊を動かすアプリのリポジトリを、自分のアカウントの**公開**リポジトリとして作る（例：`gh repo create <自分>/marubatsu --public --add-readme --clone`）
2. そのリポジトリの**外**で Claude Code を開き、「このアプリのリポジトリにエージェント部隊を入れて」と頼む
   （一式を入れたリポジトリの中で開くと、そのセッションは部隊の「場」になり、ファイルの編集もコマンドも止まる）
3. スキルの案内に沿って、GitHub の準備（`setup_github.sh`）、トークンと Secrets（`set_secrets.sh`）、動作確認をする
4. 作りたいもの（目的・価値・制約）を Issue に書き、止めるスイッチ `AGENTS_ENABLED` を `true` にする。部隊がすぐ起きる
5. できあがると develop から main への PR が出る。受け入れるならマージする

手順の全体は [SKILL.md](plugins/agentorg/skills/agentorg/SKILL.md)、GitHub の準備は
[setup.md](plugins/agentorg/skills/agentorg/references/setup.md)。

**気をつけること**：起こす仕組みは、Claude の契約の利用上限を手元の Claude と分け合う（1回10体・3往復まで。1日の回数の上限はない）。
上限に当たると止まり、戻ると自動で起こし直す。止めたいときは `AGENTS_ENABLED` を `false` にする。
アプリのリポジトリは公開なので、Issue・PR・記録（records ブランチ）は誰でも読める。個人情報や秘密を書かない。

## ライセンス

MIT（[LICENSE](LICENSE)）。
