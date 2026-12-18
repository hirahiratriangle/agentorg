// Node から GitHub を読む get（raw.js の fetchRaw に渡す）。録画（record.js）と動画のもと（filmdata.js）で使う。
// records を渡すと、records ブランチのもの（?ref=records）はその作業場所から読む。
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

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

