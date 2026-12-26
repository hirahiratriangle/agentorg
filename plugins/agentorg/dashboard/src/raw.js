// 画面を組み立てる元（raw）を GitHub から読む。画面（github.js）と録画（record.js）で同じものを使う。
// 読み方（get）だけを差し替える。ここではブラウザにも Node にもよらないものだけを使う。
import { RAW_VERSION } from './build.js'
import { carryOf } from './carry.js'
import { ESTIMATE, ITERATION } from './stages.js'
import { usageRows } from './usage.js'

/** 一覧を何ページか続けて読む（多すぎるときは pages で打ち切る）。 */
async function list(get, path, pages = 5) {
  const out = []
  const sep = path.includes('?') ? '&' : '?'
  for (let p = 1; p <= pages; p++) {
    const rows = await get(`${path}${sep}per_page=100&page=${p}`)
    out.push(...rows)
    if (rows.length < 100) break
  }
  return out
}

/** 10体の定義ファイル（名前と中身）。 */
async function agentFilesOf(get) {
  const files = (await get('/contents/.claude/agents', { optional: true })) || []
  const names = files.filter((f) => f.name.endsWith('.md')).map((f) => f.name.slice(0, -3)).sort()
  const texts = await Promise.all(names.map((n) => get(`/contents/.claude/agents/${n}.md`, { raw: true, optional: true })))
  return names.map((name, i) => ({ name, text: texts[i] || '' }))
}

/** records ブランチの、名前の新しい順に n 個のファイルの中身。 */
async function recordTexts(get, dir, n) {
  const files = await get(`/contents/${dir}?ref=records`, { optional: true })
  if (!Array.isArray(files)) return []
  const picked = files.filter((f) => f.name.endsWith('.jsonl')).sort((a, b) => b.name.localeCompare(a.name)).slice(0, n)
  return (await Promise.all(picked.map((f) => get(`/contents/${f.path}?ref=records`, { raw: true, optional: true })))).filter(Boolean)
}

/**
 * GitHub から、画面を組み立てる元（raw）を読む。組み立ては build.js の build。
 * get(path, { raw, optional }) はリポジトリの中の場所を読む関数。画面（github.js）はブラウザから入口を通して、
 * 録画（record.js）は Actions の上で GitHub を直接読む。どちらも同じ raw になる。形を変えたら RAW_VERSION を上げる
 */
export async function fetchRaw(get, days, now = new Date()) {
  const fetchedAt = now.toISOString()
  const since = new Date(Date.parse(fetchedAt) - days * 86400e3).toISOString()
  const [constitution, kit, agentFiles, enabled, runs, wakes, guard, usage, issues, comments, reviewComments, developPRs] = await Promise.all([
    get('/contents/CONSTITUTION.md', { raw: true, optional: true }),
    // 一式を入れたときの値（agentorg の install.py が残す）
    get('/contents/.claude/agentorg.json', { raw: true, optional: true }),
    agentFilesOf(get),
    get('/actions/variables/AGENTS_ENABLED', { optional: true }),
    get('/actions/workflows/agents.yml/runs?per_page=60', { optional: true }),
    recordTexts(get, 'wakes', Math.max(2, days + 1)),
    recordTexts(get, 'guard', 10),
    // 制作ごとに見るので、期間によらずに読む（1 ファイルが 1 日分）
    recordTexts(get, 'usage', 60),
    list(get, `/issues?state=all&sort=updated&direction=desc&since=${since}`),
    list(get, `/issues/comments?sort=created&direction=desc&since=${since}`),
    list(get, `/pulls/comments?sort=created&direction=desc&since=${since}`, 2),
    list(get, '/pulls?state=open&base=develop', 1),
  ])
  // develop へのPRの合意に使う。PRのコメントは期間の外のものもいるので、PRごとに読む
  const prs = {}
  await Promise.all(
    developPRs.map(async (pr) => {
      const [cs, rs, commits, files] = await Promise.all([
        list(get, `/issues/${pr.number}/comments`, 3),
        list(get, `/pulls/${pr.number}/reviews`, 2),
        list(get, `/pulls/${pr.number}/commits`, 3),
        // だれが見るか（3体か全員か）に使う
        list(get, `/pulls/${pr.number}/files`, 1),
      ])
      const said = [
        ...cs.map((c) => ({ at: c.created_at, login: c.user?.login, body: c.body })),
        ...rs.map((r) => ({ at: r.submitted_at, login: r.user?.login, body: r.body })),
      ]
      const carry = await carryOf(get, pr, said, commits, agentFiles.map((a) => a.name))
      prs[pr.number] = { comments: cs, reviews: rs, commits, files, carry }
    }),
  )
  // 反復ごとの表に使う：反復の Issue と、作りたいものの Issue に書かれた見立て。使った量と同じく、期間によらずに読む
  const goals = [...new Set(usageRows(usage, Infinity).map((r) => r.goal))].filter(Boolean).sort((a, b) => b - a).slice(0, 10)
  const iterations = goals.length
    ? (await list(get, '/issues?state=all&sort=created&direction=asc', 10))
        .filter((i) => !i.pull_request && ITERATION.test(i.title))
        .map(({ number, title, body, created_at, closed_at }) => ({ number, title, body, created_at, closed_at }))
    : []
  const estimates = Object.fromEntries(
    await Promise.all(
      goals.map(async (n) => {
        const cs = (await get(`/issues/${n}/comments?per_page=100`, { optional: true })) || []
        return [n, cs.filter((c) => ESTIMATE.test(c.body || '')).map((c) => ({ at: c.created_at, body: c.body }))]
      }),
    ),
  )
  return {
    version: RAW_VERSION, fetchedAt, since, constitution, kit, agentFiles, enabled, runs, wakes, guard, usage,
    issues, comments, reviewComments, developPRs, prs, iterations, estimates,
  }
}

