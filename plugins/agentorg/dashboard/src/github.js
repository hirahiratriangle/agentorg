// GitHub から読む（読むだけ）。ブラウザは GitHub に直接行かず、代わりに読む入口を通す。
// - サイト（hirahira_room のトップページのアプリ「エージェント部隊」）：Django の /agentorg/dashboard/gh/（hirahira_room の
//   works/agentorg/views.py の GitHubReadView）。
//   見るリポジトリと入口の頭は、入れ物のテンプレート（agentorg/dashboard.html）が #root の data-* で渡す。
//   入口がリポジトリを決めるので、ここからはリポジトリの中の場所だけを渡す
// - 手元の開発サーバー（npm run dev）：vite.config.js の /gh。リポジトリは APP_REPO
import { RAW_VERSION, build } from './build.js'
import { fetchRaw } from './raw.js'
import { SNAPSHOTS, parseSnapshotName } from './snapshot.js'

/* global __APP_REPO__ */
const root = typeof document !== 'undefined' ? document.getElementById('root') : null
export const REPO = root?.dataset.repo || __APP_REPO__
const BASE = root?.dataset.apiBase ? root.dataset.apiBase.replace(/\/$/, '') : `/gh/repos/${REPO}`
const RAW = 'application/vnd.github.raw'

async function get(path, { raw = false, optional = false } = {}) {
  const r = await fetch(BASE + path, { headers: { Accept: raw ? RAW : 'application/vnd.github+json' } })
  if (!r.ok) {
    if (optional) return null
    throw new Error(`${path}：${r.status} ${(await r.text()).slice(0, 200)}`)
  }
  return raw ? r.text() : r.json()
}

/** 今の姿の raw（動画の再生の元。録画がまだないとき）。 */
export async function loadRaw(days) {
  return fetchRaw(get, days)
}

/** 今の様子を読む（ライブ）。 */
export async function load(days) {
  return build(await fetchRaw(get, days), { days, asOf: new Date().toISOString() })
}

// ---- 録画の再生。録画はすべての活動が終わったときに 1 回（movie.yml）、records ブランチの snapshots/〈日本時間の日付〉/ に残る（record.js） ----

/** 録画のある日（新しい順）。 */
export async function listSnapshotDays() {
  const dirs = await get(`/contents/${SNAPSHOTS}?ref=records`, { optional: true })
  if (!Array.isArray(dirs)) return []
  return dirs.filter((d) => d.type === 'dir').map((d) => d.name).sort().reverse()
}

/** その日の録画のこま（古い順）。[{ path, at, digest }] */
export async function listSnapshots(day) {
  const files = (await get(`/contents/${SNAPSHOTS}/${day}?ref=records`, { optional: true })) || []
  return files
    .map((f) => ({ path: f.path, ...parseSnapshotName(f.name) }))
    .filter((f) => f.at)
    .sort((a, b) => a.at.localeCompare(b.at))
}

/** こま 1 つの raw（gzip を戻す）。 */
export async function snapshotRaw(path) {
  const r = await fetch(`${BASE}/contents/${path}?ref=records`, { headers: { Accept: RAW } })
  if (!r.ok) throw new Error(`${path}：${r.status}`)
  const text = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text()
  const raw = JSON.parse(text)
  if (raw.version !== RAW_VERSION) throw new Error(`${path} は形の版が違う（${raw.version}）`)
  return raw
}
