// 小さな直しと、中身が同じコミット（一式の .github/scripts/reviewers.py の same_by・lines_of と同じ決まり。変えるときは両方）。
// GitHub を読んで、コミットごとに { same, size } にする。数えるのは org.js の consentOf
import { CRITERIA, speakerOf, stanceOf } from './org.js'

const timeOf = (c) => Date.parse(c.commit?.committer?.date)

/** 直しの行数（足した行と消した行の合計）。小さいと言い切れないものは null */
async function sizeOf(commit, same) {
  const parents = commit?.parents || []
  if (parents.length > 1) return (await same(parents[0].sha, commit.sha)) ? 0 : null
  const files = commit?.files
  if (!files?.length || files.length >= 100) return null
  if (files.some((f) => !f.patch)) return null
  if (files.some((f) => f.filename.startsWith('docs/requirements/') && f.patch.split('\n').some((l) => CRITERIA.test(l)))) return null
  return files.reduce((a, f) => a + (f.changes || 0), 0)
}

/** base から分かれたあとに変わったファイルの中身が、2 つのコミットで同じか */
function sameBy(get, base) {
  const seen = new Map()
  const read = (sha) => {
    if (!seen.has(sha)) {
      seen.set(sha, (async () => {
        const [diff, tree] = await Promise.all([
          get(`/compare/${base}...${sha}`, { optional: true }),
          get(`/git/trees/${sha}?recursive=1`, { optional: true }),
        ])
        if (!diff?.files || diff.files.length >= 300 || !tree?.tree?.length || tree.truncated) return null
        return {
          changed: diff.files.flatMap((f) => [f.filename, f.previous_filename].filter(Boolean)),
          blobs: new Map(tree.tree.map((x) => [x.path, `${x.mode} ${x.sha}`])),
        }
      })())
    }
    return seen.get(sha)
  }
  return async (a, b) => {
    const [x, y] = await Promise.all([read(a), read(b)])
    return Boolean(x && y) && [...x.changed, ...y.changed].every((f) => x.blobs.get(f) === y.blobs.get(f))
  }
}

/** 書き直していない前の立場があるときだけ、そのあとのコミットを読む。{ sha: { same：一つ前のコミットと中身が同じか, size } } */
export async function carryOf(get, pr, said, commits, agents) {
  const list = commits.filter((c) => !Number.isNaN(timeOf(c))).sort((a, b) => timeOf(a) - timeOf(b))
  if (list.length < 2) return {}
  const proposer = speakerOf(pr.title, agents)
  const last = {}
  for (const s of said) {
    const m = s.login === pr.user?.login ? stanceOf(s.body) : null
    const t = Date.parse(s.at)
    if (m && m.name !== proposer && agents.includes(m.name) && !(last[m.name] > t)) last[m.name] = t
  }
  const old = Object.values(last).filter((t) => t <= timeOf(list[list.length - 1]))
  if (!old.length) return {}
  const from = Math.min(...old)
  const same = sameBy(get, pr.base?.ref || 'develop')
  const out = {}
  await Promise.all(
    list.map(async (c, i) => {
      if (timeOf(c) < from) return
      const detail = await get(`/commits/${c.sha}`, { optional: true })
      out[c.sha] = { size: await sizeOf(detail, same), same: i > 0 && (await same(list[i - 1].sha, c.sha)) }
    }),
  )
  return out
}
