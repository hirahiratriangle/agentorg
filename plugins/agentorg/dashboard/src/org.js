// 一式の約束（憲法・guard.py）にそろえた読み方。画面からは切り離し、node --test で確かめる。

export const HUMAN = '人間'

// 書き出しの名乗り「【名前】」。宛先「【宛先：名前】」は名乗りではない
const TAG = /^\s*【([^】：:]+)】/
// 立場：guard.py の STANCE と同じ
const STANCE = /^\s*【([^】]+)】\s*(賛成|反対|意見なし)/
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

/**
 * develop へのPRの合意（憲法第6条6・guard.py の check_merge_consent と同じ数え方）。
 * pr: { title, user: { login } }
 * said: [{ at, login, body }]（PRへのコメントとレビュー）
 * commitDates: 各コミットの日時
 */
export function consentOf(pr, said, commitDates, agents) {
  const proposer = speakerOf(pr.title, agents)
  const others = agents.filter((n) => n !== proposer)
  const dates = commitDates.map((d) => Date.parse(d)).filter((t) => !Number.isNaN(t))
  const lastCommit = dates.length ? Math.max(...dates) : null
  const login = pr.user?.login
  const now = {} // 最後のコミットのあとの立場
  const before = {} // それより前の立場（直したので、あらためて検討が要る）
  const sorted = said
    .map((s) => ({ ...s, t: Date.parse(s.at) }))
    .filter((s) => !Number.isNaN(s.t))
    .sort((a, b) => a.t - b.t)
  for (const s of sorted) {
    const m = stanceOf(s.body)
    if (!m || s.login !== login || !others.includes(m.name)) continue
    if (lastCommit !== null && s.t > lastCommit) now[m.name] = { stance: m.stance, at: s.at }
    else before[m.name] = { stance: m.stance, at: s.at }
  }
  const missing = others.filter((n) => !now[n])
  const against = others.filter((n) => now[n]?.stance === '反対')
  const anyFor = others.some((n) => now[n]?.stance === '賛成')
  let state
  if (!proposer) state = '名乗りなし'
  else if (lastCommit === null) state = '確かめられない'
  else if (against.length) state = '反対あり'
  else if (missing.length) state = '検討待ち'
  else if (!anyFor) state = '賛成なし'
  else state = 'マージできる'
  return { proposer, others, now, before, missing, against, state, lastCommit }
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
