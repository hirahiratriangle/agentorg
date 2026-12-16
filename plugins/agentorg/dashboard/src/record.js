// 部隊の様子を 1 こま録画する（Node。agents.yml が起動の終わりに呼ぶ）。
//
//   node .github/scripts/record.mjs --records <records ブランチの作業場所>
//
// 画面と同じ fetchRaw（raw.js）で GitHub を読み、records ブランチの snapshots/ に gzip で残す。
// records ブランチのもの（wakes/・guard/）は作業場所から読む（この起動の記録はまだ push していないため）。
// 前のこまと同じ姿（時刻を除いた中身が同じ）なら残さない。読むリポジトリは GITHUB_REPOSITORY、トークンは GH_TOKEN。
// 一式には、これを 1 つにまとめた .github/scripts/record.mjs が入る（npm run build:recorder で作る。直接直さない）。
// 失敗しても起動は止めない（記録の手順の中で、失敗は知らせるだけにする）。
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { fetchRaw } from './raw.js'
import { SNAPSHOTS, digestBody, parseSnapshotName, snapshotPath } from './snapshot.js'

/** 読む期間（日）。画面で選べる最長 */
export const DAYS = 14

/** records ブランチの作業場所から読む（?ref=records の場所）。まだ push していないこの起動の記録も入る。 */
function localRecords(records, path, raw) {
  const rel = decodeURIComponent(path.replace(/^\/contents\//, '').replace(/\?ref=records$/, ''))
  const full = join(records, rel)
  if (!existsSync(full)) return null
  if (statSync(full).isDirectory()) {
    return readdirSync(full).map((name) => ({ name, path: `${rel}/${name}`, type: statSync(join(full, name)).isDirectory() ? 'dir' : 'file' }))
  }
  return raw ? readFileSync(full, 'utf8') : JSON.parse(readFileSync(full, 'utf8'))
}

export function makeGet(repo, token, records = null) {
  return async (path, { raw = false, optional = false } = {}) => {
    if (records && /^\/contents\/.*\?ref=records$/.test(path)) {
      const found = localRecords(records, path, raw)
      if (found === null && !optional) throw new Error(`${path}：ない`)
      return found
    }
    const r = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      headers: {
        Accept: raw ? 'application/vnd.github.raw' : 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'agentorg-recorder',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    })
    if (!r.ok) {
      if (optional) return null
      throw new Error(`${path}：${r.status}`)
    }
    return raw ? r.text() : r.json()
  }
}

/** いちばん新しいこまの要約の頭。なければ null。 */
export function lastDigest(records) {
  let days = []
  try {
    days = readdirSync(join(records, SNAPSHOTS)).sort()
  } catch {
    return null
  }
  for (const day of days.reverse()) {
    const names = readdirSync(join(records, SNAPSHOTS, day))
      .map((n) => parseSnapshotName(n))
      .filter((p) => p.at)
      .sort((a, b) => a.at.localeCompare(b.at))
    if (names.length) return names[names.length - 1].digest
  }
  return null
}

/** raw を 1 こまとして残す。同じ姿なら残さない。{ status, path? } */
export function save(records, raw) {
  const digest = createHash('sha256').update(digestBody(raw)).digest('hex')
  if (lastDigest(records) === digest.slice(0, 12)) return { status: 'same' }
  const path = snapshotPath(raw.fetchedAt, digest)
  mkdirSync(dirname(join(records, path)), { recursive: true })
  writeFileSync(join(records, path), gzipSync(JSON.stringify(raw)))
  return { status: 'recorded', path }
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const i = argv.indexOf('--records')
  const records = i >= 0 ? argv[i + 1] : null
  const repo = env.GITHUB_REPOSITORY
  if (!records || !repo) throw new Error('--records と GITHUB_REPOSITORY が要る')
  const raw = await fetchRaw(makeGet(repo, env.GH_TOKEN, records), DAYS)
  const result = save(records, raw)
  console.log(result.status === 'recorded' ? `録画した：${result.path}` : '前と同じ姿なので録画しない')
  return result
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.log(`::warning::録画できなかった：${e.message}`)
  })
}
