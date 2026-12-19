# エージェント部隊の様子を見る画面

エージェント部隊（憲法で統治された10体）が動いているアプリのリポジトリを GitHub から読み、エージェント群の動きを1枚の画面に出す。React（Vite）。
**読むだけ**で、GitHub には何も書き込まない。人間の役割（渡す・受け入れる・止める）は増やさない。

エージェント部隊（プラグイン agentorg）の可視化ツール。本体（`skills/agentorg`：一式と道具）と並べて置き、
プラグインでいっしょに配る。アプリのリポジトリには入れない（install.py は一式だけをコピーする。アプリのリポジトリはエージェント群が働く場所で、人間が見るための道具は置かない）。
画面が読むもの（定義・agentorg.json・records・【宛先】や立場の書き方）は本体が作るので、本体を変えたらここも確かめる。

## 開く

**手元**：開発サーバーが GitHub を代わりに読む。Node.js 20 以上。

```bash
cd plugins/agentorg/dashboard   # プラグインとして入れたなら "${CLAUDE_PLUGIN_ROOT}/dashboard"
npm install
APP_REPO=<持ち主>/<アプリのリポジトリ> npm run dev
```

http://127.0.0.1:5178/ を開く。60秒ごとに読み直す。

- 読むトークンは `GH_TOKEN`、なければ `gh auth token` の値。リポジトリを読める人のものでよい
  （Contents・Issues・Pull requests・Actions の読み取り。`AGENTS_ENABLED` は Variables を読める人だけ出る）
- トークンは開発サーバーの中だけで使い、ブラウザには渡さない。サーバーは **GET だけ**を **`APP_REPO` のリポジトリだけ**に通す

## サイトに載せる（例：hirahiraroom）

サーバーのあるサイトに載せるときは、開発サーバーの代わりに、サイトの側に GitHub を代わりに読む入口を作る。守ることは同じ
（GET だけ・見るリポジトリはサーバーが決める・トークンはサーバーの中だけ）。画面は、入れ物の HTML の `#root` に
`data-repo`（見るリポジトリ）と `data-api-base`（入口の頭。`<頭>/<リポジトリの中の場所>` で GitHub の
`/repos/<見るリポジトリ>/<場所>` を返す）を書いておけば、そこから読む。

hirahiraroom では、サイト（Django）のトップページのアプリ「エージェント部隊」として載せている（ログインが要る）。
ビルドして、サイトの static に出す：

```bash
cd plugins/agentorg/dashboard   # プラグインとして入れたなら "${CLAUDE_PLUGIN_ROOT}/dashboard"
npm install
OUT_DIR=~/Repositories/hirahira_room/works/agentorg/static/agentorg/dashboard npm run build
```


## 画面

- 会話（`#/`）：会話と、Issue・PR の一覧
- 自己紹介（`#/agents`）：10体のカードと、宛先・起動・止められた操作
- 活動（`#/activity`）：制作（作りたいもの）ごとに、誰が、どのモデルで、どれだけ動いたか。アプリの records ブランチの `usage/`（1.18.0 から。時刻の入った 1.19.0 からの行）を `src/usage.js` で集計する

## 録画と再生

録画もこのツールの一部。すべての活動が終わったときに 1 回だけ（10体の宣言がそろい、部隊の PR が開いていないとき）、アプリの `movie.yml` が、制作の動画といっしょに録画（`src/record.js` を 1 つにまとめた、
一式の `.github/scripts/record.mjs`）を動かし、画面を組み立てる元（raw）を、アプリの records ブランチの
`snapshots/〈日本時間の日付〉/〈UTC の時刻〉-〈中身の要約の頭〉.json.gz` に残す。前のこまと同じ姿なら残さない。
サーバーも DB も要らない。

画面の「録画」で再生に切り替える。はじめは「いままで」（GitHub の今の姿。直近 14 日）を元に流すので、途中の様子も見られる。日を選ぶと、その日の録画を元にする。出来事（Issue・PR・コメント・レビュー・マージ・閉じた）の時刻ごとに、その時の姿を組み立て直して流す（`src/timeline.js` の `rawAt`）。会話が一言ずつ浮かび上がり、Issue・PR が現れ、マージされ、閉じていく。速さ（ゆっくり・ふつう・はやい）を選べ、つまみで好きな時刻に移れる。ラベルは付いた時刻が残らないので、いまのラベルのまま出る（サイトでも手元でも同じ）。

- 読む：`src/raw.js` の `fetchRaw(get, days)`。画面（`src/github.js`）と録画（`src/record.js`）は読み方 `get` だけが違う。
  形を変えたら `RAW_VERSION`（`src/build.js`）を上げる（違う版のこまは再生しない）
- 組み立てる：`src/build.js` の `build(raw, { days, asOf })`。期間は asOf（再生では録画した時刻）から数える
- 録画を直したら `npm run build:recorder` で一式の `record.mjs` を作り直し、本体の `scripts/test_kit.sh` を流す

## 出すもの

画面は 2 つ。切り替えは URL の `#` のあと（`#/` と `#/agents`）で行い、置き場所の URL は変えない。

**会話（トップ。`src/Conversation.jsx`）**

| 区画 | 元にするもの |
|---|---|
| 会話 | Issue・PR・コメント・レビューを古い順に、発言者ごとの吹き出しで（人間は右）。【宛先：名前】、応えていない問いかけ（第7条）には「未応」。押すと全文 |
| Issue | 期間のあいだに動いた Issue。名乗りのないものは「作りたいもの」（人間が渡したもの）。押すと、その Issue の会話だけにする |
| PR | 期間のあいだに動いた PR。develop あての開いている PR は合意の状態も出し、押すと体ごとの立場（第6条6。数え方は guard.py と同じ）を会話の上に出す |

**自己紹介（`#/agents`。`src/Agents.jsx`）**

| 区画 | 元にするもの |
|---|---|
| 体ごとのカード | `.claude/agents/*.md`（説明・エニアグラム・モデル）と、件数・宛先の出入り・未応・止められた回数・最後の動き。「会話を見る」でトップをそのエージェントの会話だけにする |
| 宛先の表 | 【宛先：…】の数（行が出した側） |
| 起動 | `agents.yml` の実行と、records の `wakes/`（往復の数・分・止められた数・エラー） |
| guard に止められた | records の `guard/` |

名乗りのない書き込みは「人間」として出す。宛先・往復は憲法 v0.8 からの約束なので、それより前の版では空のまま。

## 確かめる

```bash
npm test
```

読み方（名乗り・宛先・立場・合意・wakes）と組み立て（build）の確かめ。画面には触れない。
