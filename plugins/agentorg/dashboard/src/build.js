// 画面を組み立てる（GitHub は読まない。ライブでも再生でも同じ）。
// raw は github.js の fetchRaw か、録画（hirahira_room の works/agentorg/recorder.py）が残したもの。
// asOf はその時刻。期間（days）は asOf から数える（再生では、録画した時刻から）。
import { usageRows } from './usage.js'
import { HUMAN, addresseesOf, consentOf, frontmatter, parseJsonl, speakerOf, wakesByRun } from './org.js'

/** raw の形の版。github.js と recorder.py で同じにする。 */
export const RAW_VERSION = 1

function event(kind, item, agents, extra = {}) {
  const body = item.body || ''
  const head = kind === 'issue' || kind === 'pr' ? item.title : body
  return {
    kind,
    at: item.created_at || item.submitted_at,
    who: speakerOf(head, agents) || HUMAN,
    to: addresseesOf(`${item.title || ''}\n${body}`, agents),
    text: (kind === 'issue' || kind === 'pr' ? item.title : body).replace(/^\s*【[^】]+】\s*/, '').slice(0, 240),
    // 会話の画面で出す全文（Issue・PR は本文、コメント・レビューはそのまま）
    body: (kind === 'issue' || kind === 'pr' ? `${item.title}\n\n${body}` : body).replace(/^\s*【[^】]+】\s*/, '').trim(),
    url: item.html_url,
    ...extra,
  }
}

function numberOf(url) {
  return Number(/\/(?:issues|pulls)\/(\d+)/.exec(url || '')?.[1]) || null
}

export function build(raw, { days, asOf }) {
  const asOfMs = Date.parse(asOf)
  const since = new Date(asOfMs - days * 86400e3).toISOString()
  const sinceMs = Date.parse(since)
  // 時刻は文字列のままでは比べない（GitHub はミリ秒なし、toISOString はミリ秒つき）
  const after = (t) => {
    const x = Date.parse(t)
    return x >= sinceMs && x <= asOfMs
  }
  const agents = raw.agentFiles.map(({ name, text }) => {
    const fm = frontmatter(text || '')
    const enneagram = /エニアグラム[：:]\s*(.+)/.exec(text || '')?.[1]?.trim()
    return { name, description: fm.description || '', model: fm.model || '', enneagram }
  })
  const names = agents.map((a) => a.name)
  const constitution = /憲法\s*v([\d.]+)/.exec(raw.constitution || '')?.[1] || null
  let kit = null
  try {
    kit = raw.kit ? JSON.parse(raw.kit) : null
  } catch {
    kit = null
  }
  const issues = raw.issues.filter((i) => Date.parse(i.updated_at) >= sinceMs)
  const titles = Object.fromEntries(raw.issues.map((i) => [i.number, i.title]))

  // 「もとのPR：#番号」が入ったか。期間の外で動いていないものは分からないので、入ったとみなす
  const merged = (n) => {
    const it = raw.issues.find((i) => i.number === n)
    return !it || Boolean(it.pull_request?.merged_at)
  }
  const consents = raw.developPRs.map((pr) => {
    const { comments: cs = [], reviews: rs = [], commits = [], files = null } = raw.prs[pr.number] || {}
    const said = [
      ...cs.map((c) => ({ at: c.created_at, login: c.user?.login, body: c.body })),
      ...rs.map((r) => ({ at: r.submitted_at, login: r.user?.login, body: r.body })),
    ]
    const dates = commits.map((c) => ({ at: c.commit?.committer?.date, ...raw.prs[pr.number]?.carry?.[c.sha] }))
    return { pr, labels: pr.labels.map((l) => l.name), reviews: rs, ...consentOf(pr, said, dates, names, files, merged) }
  })

  const reviewEvents = consents.flatMap(({ pr, reviews }) =>
    reviews
      .filter((r) => r.body && after(r.submitted_at))
      .map((r) => event('review', r, names, { number: pr.number, title: pr.title })),
  )
  const events = [
    ...issues.filter((i) => after(i.created_at)).map((i) => event(i.pull_request ? 'pr' : 'issue', i, names, { number: i.number })),
    ...raw.comments.filter((c) => after(c.created_at)).map((c) => {
      const n = numberOf(c.issue_url)
      return event('comment', c, names, { number: n, title: titles[n] })
    }),
    ...raw.reviewComments.filter((c) => after(c.created_at)).map((c) => {
      const n = numberOf(c.pull_request_url)
      return event('comment', c, names, { number: n, title: titles[n] })
    }),
    ...reviewEvents,
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

  // 作りたいもの：人間が立てた（名乗りのない）Issue
  const wants = issues
    .filter((i) => !i.pull_request && !speakerOf(i.title, names))
    .map((i) => ({
      ...i,
      related: issues.filter((j) => j.number !== i.number && new RegExp(`#${i.number}(?!\\d)`).test(`${j.title}\n${j.body || ''}`)),
    }))
  // Issue と PR の一覧（会話の画面の右）。期間のあいだに動いたもの
  const threads = issues.map((i) => {
    const who = speakerOf(i.title, names)
    return {
      number: i.number,
      kind: i.pull_request ? 'pr' : 'issue',
      title: i.title.replace(/^\s*【[^】]+】\s*/, ''),
      who: who || HUMAN,
      want: !i.pull_request && !who,
      state: i.pull_request?.merged_at ? 'merged' : i.state,
      labels: (i.labels || []).map((l) => (typeof l === 'string' ? l : l.name)),
      url: i.html_url,
      updatedAt: i.updated_at,
    }
  })
  const guard = raw.guard.flatMap((t) => parseJsonl(t))
  const wakes = raw.wakes.flatMap((t) => parseJsonl(t))

  return {
    constitution,
    kit,
    agents,
    enabled: raw.enabled?.value ?? null,
    runs: raw.runs?.workflow_runs || [],
    wakes: wakesByRun(wakes),
    guard: guard.filter((g) => Date.parse(g.time) >= sinceMs && Date.parse(g.time) <= asOfMs).sort((a, b) => Date.parse(b.time) - Date.parse(a.time)),
    // 使った量（1.19.0 から。前の録画にはない）
    usage: usageRows(raw.usage || [], asOfMs),
    // 反復ごとの表に使う（1.25.0 から。前の録画にはない）
    iterations: raw.iterations || [],
    estimates: raw.estimates || {},
    events,
    consents,
    wants,
    threads,
    since,
    asOf,
    loadedAt: raw.fetchedAt,
  }
}
