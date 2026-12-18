// エージェント部隊の様子を見る画面（一式 agentorg の一部。アプリのリポジトリには入れない）のビルド設定と、手元の開発サーバー。
//
// サイトに載せる：hirahira_room のトップページのアプリ「エージェント部隊」（/agentorg/dashboard/。ログインが要る）。
//   OUT_DIR=<hirahira_room>/works/agentorg/static/agentorg/dashboard npm run build
// で出し、hirahira_room の入れ物のテンプレート（agentorg/dashboard.html）が app.js・app.css を決まった名前で読む。
// 出来たものは hirahira_room でコミットしてデプロイする。OUT_DIR を渡さなければ dist/ に出る。
// ファイル名にハッシュを付けない・1 つにまとめるのは、hirahira_room の collectstatic がハッシュを付け、
// {% static %} がその名前を返すため。
// サイトでは GitHub を hirahira_room の Django（/agentorg/dashboard/gh/）が代わりに読む。見るリポジトリは
// 本番のアプリ設定 AGENTORG_REPO、トークンは AGENTORG_GH_TOKEN。
//
// 手元で作りながら見る：npm run dev（APP_REPO が要る）。GitHub は、この開発サーバーが代わりに読む（/gh/... → https://api.github.com/...）。
// - トークンはサーバーの中だけで使い、ブラウザには渡さない
// - 通すのは GET だけ、行き先は APP_REPO のリポジトリだけ（画面からは何も書き換えられない）
//
// 環境変数：
//   APP_REPO   （npm run dev）見るリポジトリ（例：your-account/kakeibo）。必須
//   GH_TOKEN  （npm run dev）読むためのトークン。なければ `gh auth token` の値を使う
//   OUT_DIR   （npm run build）出す場所。なければ dist/
//
// npm run build:recorder：録画（src/record.js）を一式の .github/scripts/record.mjs にまとめる。録画や読み方（raw.js）を直したら流す
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const REPO = (process.env.APP_REPO || '').trim()

function token() {
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN.trim()
  try {
    return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8' }).trim()
  } catch {
    return ''
  }
}

function githubReadOnly() {
  const prefix = `/repos/${REPO}`
  return {
    name: 'github-read-only',
    configureServer(server) {
      const tok = token()
      if (!tok) server.config.logger.warn('トークンがありません（GH_TOKEN か gh auth login）。公開の範囲だけ読みます。')
      server.middlewares.use('/gh', async (req, res) => {
        const path = req.url || '/'
        if (req.method !== 'GET') {
          res.statusCode = 405
          return res.end('読むだけです（GET のみ）')
        }
        if (!(path === prefix || path.startsWith(prefix + '/') || path.startsWith(prefix + '?'))) {
          res.statusCode = 403
          return res.end(`${REPO} 以外は読みません`)
        }
        try {
          const r = await fetch('https://api.github.com' + path, {
            headers: {
              Accept: req.headers.accept || 'application/vnd.github+json',
              'X-GitHub-Api-Version': '2022-11-28',
              'User-Agent': 'hirahira-agentorg-dashboard',
              ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
            },
          })
          res.statusCode = r.status
          for (const h of ['content-type', 'link']) {
            const v = r.headers.get(h)
            if (v) res.setHeader(h, v)
          }
          res.end(Buffer.from(await r.arrayBuffer()))
        } catch (e) {
          res.statusCode = 502
          res.end(String(e))
        }
      })
    },
  }
}

const outDir = process.env.OUT_DIR ? resolve(process.env.OUT_DIR) : fileURLToPath(new URL('./dist', import.meta.url))

// 録画（src/record.js）を 1 つにまとめ、一式の .github/scripts/record.mjs に出す（npm run build:recorder）。
// アプリのリポジトリには可視化ツールを入れないので、録画に要るものだけをまとめて一式に入れる
const recorderOut = fileURLToPath(new URL('../skills/agentorg/assets/kit/dot-github/scripts', import.meta.url))

export default defineConfig(({ command, mode }) => {
  if (command === 'build' && (mode === 'recorder' || mode === 'filmdata')) {
    // 録画（record.mjs）と動画のもと（film-data.mjs）を、それぞれ 1 つのファイルにまとめる。
    // ファイルの頭の説明は、package.json の build:recorder がまとめたあとに足す
    const [src, name] = mode === 'recorder' ? ['./src/record.js', 'record.mjs'] : ['./src/filmdata.js', 'film-data.mjs']
    return {
      build: {
        ssr: fileURLToPath(new URL(src, import.meta.url)),
        outDir: recorderOut,
        emptyOutDir: false,
        target: 'node20',
        minify: false,
        rollupOptions: { output: { entryFileNames: name, format: 'es' } },
      },
    }
  }
  if (command === 'build' && mode === 'film') {
    // フィルム（動画を作るときの画面）。一式の .github/scripts/film/ に出す（npm run build:film）
    return {
      plugins: [react()],
      define: { __APP_REPO__: JSON.stringify('') },
      base: './',
      build: {
        outDir: fileURLToPath(new URL('../skills/agentorg/assets/kit/dot-github/scripts/film', import.meta.url)),
        emptyOutDir: true,
        target: 'es2022',
        rollupOptions: {
          input: fileURLToPath(new URL('./src/film.jsx', import.meta.url)),
          output: { entryFileNames: 'film.js', assetFileNames: 'film[extname]', inlineDynamicImports: true, format: 'iife' },
        },
      },
    }
  }
  if (command === 'build') {
    return {
      plugins: [react()],
      // サイトではリポジトリを #root の data-repo から読む（src/github.js）
      define: { __APP_REPO__: JSON.stringify('') },
      build: {
        outDir,
        emptyOutDir: true,
        target: 'es2022',
        rollupOptions: {
          input: fileURLToPath(new URL('./src/main.jsx', import.meta.url)),
          output: { entryFileNames: 'app.js', assetFileNames: 'app[extname]', inlineDynamicImports: true },
        },
      },
    }
  }
  if (!/^[\w.-]+\/[\w.-]+$/.test(REPO)) {
    throw new Error('見るリポジトリを APP_REPO に入れてください（例：APP_REPO=your-account/kakeibo npm run dev）')
  }
  return {
    plugins: [react(), githubReadOnly()],
    define: { __APP_REPO__: JSON.stringify(REPO) },
    server: { port: Number(process.env.PORT) || 5178, host: '127.0.0.1' },
  }
})
