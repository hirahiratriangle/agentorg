// 動画のもとになる録画のデータを作る（Node。.github/workflows/movie.yml が、部隊の活動が完全に終わったときに呼ぶ）。
//
//   node .github/scripts/film-data.mjs --issue <作りたいものの Issue の番号> --out <書き出す .js>
//
// 画面と同じ fetchRaw（raw.js）で、作りたいものの Issue を立てた時から今までを GitHub から読み、
// こま（出来事の時刻。timeline.js の momentsOf）を、Issue を立てた時から最後の出来事までに絞って、
// window.__AGENTORG_FILM__ = { raw, moments, issue } の形で書き出す（フィルムの画面 film/ がこれを読む）。
// 読むリポジトリは GITHUB_REPOSITORY、トークンは GH_TOKEN。
// 一式には、これを 1 つにまとめた .github/scripts/film-data.mjs が入る（npm run build:recorder で作る。直接直さない）。
import { writeFileSync } from 'node:fs'
import { fetchRaw } from './raw.js'
import { makeGet } from './get.js'
import { momentsOf } from './timeline.js'

const DAY = 86400e3

/** 作りたいものの Issue を立てた時から後のこまだけにする。 */
export function filmMoments(raw, since) {
  const from = Date.parse(since)
  return momentsOf(raw).filter((t) => t >= from)
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const arg = (name) => {
    const i = argv.indexOf(name)
    return i >= 0 ? argv[i + 1] : null
  }
  const number = Number(arg('--issue'))
  const out = arg('--out')
  const repo = env.GITHUB_REPOSITORY
  if (!number || !out || !repo) throw new Error('--issue と --out と GITHUB_REPOSITORY が要る')
  const get = makeGet(repo, env.GH_TOKEN)
  const issue = await get(`/issues/${number}`)
  // Issue を立てた日の前の日から読む（その日の出来事をすべて入れるため）
  const days = Math.ceil((Date.now() - Date.parse(issue.created_at)) / DAY) + 1
  const raw = await fetchRaw(get, days)
  const moments = filmMoments(raw, issue.created_at)
  if (!moments.length) throw new Error('こまがない')
  const film = { raw, moments, issue: { number, title: issue.title } }
  writeFileSync(out, `window.__AGENTORG_FILM__ = ${JSON.stringify(film)};\n`)
  console.log(`こま：${moments.length}（${new Date(moments[0]).toISOString()} から ${new Date(moments[moments.length - 1]).toISOString()} まで）`)
  return film
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(`動画のもとを作れなかった：${e.message}`)
    process.exit(1)
  })
}
