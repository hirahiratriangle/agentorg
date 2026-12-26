// 一式の約束（憲法・guard.py）にそろえた読み方。画面からは切り離し、node --test で確かめる。

export const HUMAN = '人間'

// 書き出しの名乗り「【名前】」。宛先「【宛先：名前】」は名乗りではない
const TAG = /^\s*【([^】：:]+)】/
// 立場：guard.py の STANCE と同じ
const STANCE = /^\s*【([^】]+)】\s*(賛成|反対|意見なし)(?=$|[\s。．.、,，：:！!（(「]|です|とします|に改め)/
const TO = /【宛先[：:]([^】]+)】/g

/** 書き出しの名乗り。エージェントの名前でなければ null。 */
export function speakerOf(text, agents) {
  const m = TAG.exec(text || '')
  return m && agents.includes(m[1].trim()) ? m[1].trim() : null
}

/** 本文の中の宛先（【宛先：a・b】）。エージェントの名前だけ、重ねずに返す。 */
export function addresseesOf(text, agents) {
  const out = []
  // 引用（「…」・`…`・コードの塊）の中の宛先は、例として挙げたもので問いかけではない
  const plain = (text || '').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '').replace(/「[^「」]*」/g, '')
  for (const m of plain.matchAll(TO)) {
    for (const n of m[1].split(/[・、,，\s]+/)) {
      const name = n.trim()
      if (agents.includes(name) && !out.includes(name)) out.push(name)
    }
  }
  return out
}

export function stanceOf(text) {
  const m = STANCE.exec(text || '')
  return m ? { name: m[1].trim(), stance: m[2] } : null
}

// だれが見るか（一式の .github/scripts/reviewers.py と同じ決まり。変えるときは両方）
const LIGHT = ['test', 'hantai', 'youken', 'seika', 'shugo']
export const CRITERIA = /^[+-](?:\s*[-*]\s+[ABDR]\d+(?!\d)|[ \t　]+\S|#+.*受け入れ条件)/

/** テストだけ・受け入れ条件などを変えない文書だけのPRか（3体で見てよいか） */
export function isLight(files) {
  if (!files?.length || files.length >= 100) return false
  return files.every((f) => {
    if (![f.filename, f.previous_filename].filter(Boolean).every((n) => /^(tests|docs)\//.test(n) || n === 'test.sh')) return false
    if (/^docs\/design\//.test(f.filename) || f.filename === 'docs/backlog/models.md') return false
    if (!/^docs\/requirements\//.test(f.filename)) return true
    return Boolean(f.patch) && !['added', 'removed', 'renamed'].includes(f.status) && !f.patch.split('\n').some((l) => CRITERIA.test(l))
  })
}

const saysAll = (bodies, agents = null) =>
  bodies.some((b) => {
    const n = /^\s*【([a-z]+)】\s*全員で見る/.exec(b || '')?.[1]
    return Boolean(n) && (!agents || agents.includes(n))
  })

function reviewersOf(others, files, bodies, agents) {
  if (!isLight(files) || saysAll(bodies, agents)) return [...others]
  const few = LIGHT.filter((n) => others.includes(n)).slice(0, 3)
  return few.length === 3 ? few : [...others]
}

/** 本文の「もとのPR：#33」の番号 */
export const basesOf = (body) => [...(body || '').matchAll(/もとのPR[：:]\s*((?:#\d+[、,\s]*)+)/g)].flatMap((m) => [...m[1].matchAll(/#(\d+)/g)].map((x) => Number(x[1])))

// 小さな直しのあとも、前の立場をそのまま数えてよい行数（reviewers.py の SMALL）
const SMALL = 30
// 出した者の途中の報告にある「まだ直す」（todo.py の PAUSE・MORE）
const PAUSE = /^\s*【[a-z]+】\s*途中[：:]/
const MORE = /(?:^[\s\-・*]*|途中[：:]\s*)まだ直す(?=$|[\s。：:（(])/m

/**
 * develop へのPRの合意（憲法第6条6・guard.py の check_merge_consent と同じ数え方）。
 * pr: { title, user: { login } }
 * said: [{ at, login, body }]（PRへのコメントとレビュー）
 * commits: 各コミットの日時か、{ at, same, size }（carry.js の carryOf。なければ、前の立場は数えない）
 */
export function consentOf(pr, said, commits, agents, files = null, merged = () => true) {
  const proposer = speakerOf(pr.title, agents)
  const all = agents.filter((n) => n !== proposer)
  const bodies = said.filter((s) => s.login === pr.user?.login).map((s) => s.body)
  const list = commits.map((c) => (typeof c === 'string' ? { at: c } : c || {})).map((c) => ({ ...c, t: Date.parse(c.at) }))
    .filter((c) => !Number.isNaN(c.t)).sort((a, b) => a.t - b.t)
  const lastCommit = list.length ? list[list.length - 1].t : null
  // 中身が前と完全に同じコミット（取り込んだだけ）なら、その前から数える
  let i = list.length - 1
  while (i > 0 && list[i].same) i -= 1
  const from = list.length ? list[i].t : null
  const login = pr.user?.login
  const now = {} // 最後のコミットのあとの立場
  const before = {} // それより前の立場（直したので、あらためて検討が要る）
  const sorted = said
    .map((s) => ({ ...s, t: Date.parse(s.at) }))
    .filter((s) => !Number.isNaN(s.t))
    .sort((a, b) => a.t - b.t)
  for (const s of sorted) {
    const m = stanceOf(s.body)
    if (!m || s.login !== login || !all.includes(m.name)) continue
    if (from !== null && s.t > from) now[m.name] = { stance: m.stance, at: s.at }
    else before[m.name] = { stance: m.stance, at: s.at, t: s.t }
  }
  // 反対していた者は、3体で見るPRでも、直したあとに必ず見直す
  const others = reviewersOf(all, files, bodies, agents)
  others.push(...all.filter((n) => !others.includes(n) && (now[n] || before[n])?.stance === '反対'))
  // 小さな直しのあとは、前の立場をそのまま数える（必ず見直す 3 体と、反対していた者を除く。reviewers.py の carried）
  const always = LIGHT.filter((n) => n !== proposer).slice(0, 3)
  if (!saysAll(bodies)) {
    for (const [n, b] of Object.entries(before)) {
      if (now[n] || b.stance === '反対' || always.includes(n)) continue
      const sizes = list.filter((c) => c.t >= b.t).map((c) => c.size)
      if (sizes.every((x) => typeof x === 'number') && sizes.reduce((x, y) => x + y, 0) <= SMALL) now[n] = { stance: b.stance, at: b.at, kept: true }
    }
  }
  const mine = sorted.filter((s) => proposer && speakerOf(s.body, agents) === proposer).pop()
  const more = Boolean(mine && PAUSE.test(mine.body) && MORE.test(mine.body) && !(mine.t < lastCommit))
  const missing = others.filter((n) => !now[n])
  const against = all.filter((n) => now[n]?.stance === '反対') // 見る者でなくても、反対は止まる
  const waits = basesOf(pr.body).filter((n) => !merged(n))
  const anyFor = others.some((n) => now[n]?.stance === '賛成')
  let state
  if (!proposer) state = '名乗りなし'
  else if (lastCommit === null) state = '確かめられない'
  else if (waits.length) state = `#${waits[0]} 待ち`
  else if (more) state = '続きを待つ'
  else if (against.length) state = '反対あり'
  else if (missing.length) state = '検討待ち'
  else if (!anyFor) state = '賛成なし'
  else state = 'マージできる'
  return { proposer, others, now, before, missing, against, waits, state, lastCommit }
}

/** 出来事の一覧から、エージェントごとの最後の動きと件数をまとめる。 */
export function activityByAgent(events, agents) {
  const by = Object.fromEntries(agents.map((n) => [n, { count: 0, last: null, to: {}, from: {} }]))
  for (const e of events) {
    const a = by[e.who]
    if (a) {
      a.count += 1
      if (!a.last || Date.parse(e.at) > Date.parse(a.last.at)) a.last = e
    }
    for (const to of e.to || []) {
      if (a) a.to[to] = (a.to[to] || 0) + 1
      if (by[to]) by[to].from[e.who] = (by[to].from[e.who] || 0) + 1
    }
  }
  return by
}

/**
 * 問いかけられた場所でまだ応えていない問いかけ（憲法 v0.9 第7条・第6条7）。
 * 問いかけ：本文に【宛先：X】のある書き込み。応えた：X が同じ Issue・PR に、そのあとで書いた。
 * 別の場所で応えても、問いかけられた場所に書いていなければ「まだ」と数える（v0.9 の決まりどおり）。
 * 読んだ期間より前の問いかけは見えない。
 */
export function unansweredOf(events, agents) {
  const out = []
  for (const q of events) {
    if (q.number == null) continue
    for (const to of q.to || []) {
      if (!agents.includes(to) || to === q.who) continue
      const t = Date.parse(q.at)
      const answered = events.some((e) => e.who === to && e.number === q.number && Date.parse(e.at) > t)
      if (!answered) out.push({ ...q, waiting: to })
    }
  }
  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}

/** JSON Lines。読めない行は飛ばす。 */
export function parseJsonl(text) {
  const out = []
  for (const line of (text || '').split('\n')) {
    if (!line.trim()) continue
    try {
      out.push(JSON.parse(line))
    } catch {
      /* 壊れた行は飛ばす */
    }
  }
  return out
}

/** wakes/ の start・end を、起動ごとの1行にまとめる（新しい順）。 */
export function wakesByRun(rows) {
  const runs = new Map()
  for (const r of rows) {
    if (!r.run_id) continue
    const cur = runs.get(r.run_id) || { run_id: r.run_id }
    if (r.phase === 'start') Object.assign(cur, { start: r.time, event: r.event })
    else if (r.phase === 'end') Object.assign(cur, r, { end: r.time, start: cur.start, event: cur.event || r.event })
    runs.set(r.run_id, cur)
  }
  return [...runs.values()].sort((a, b) => Date.parse(b.start || b.end) - Date.parse(a.start || a.end))
}

/** 定義ファイルの頭（--- の中）から description と model を読む。 */
export function frontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---/.exec(text || '')
  const out = {}
  if (!m) return out
  for (const line of m[1].split('\n')) {
    const kv = /^(\w+):\s*(.*)$/.exec(line)
    if (kv) out[kv[1]] = kv[2].replace(/^"(.*)"$/, '$1')
  }
  return out
}
