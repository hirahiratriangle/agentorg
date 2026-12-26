// 動画のように再生する：ある時刻 t の姿を、いまの raw から組み立て直す（rawAt）。
// raw には、Issue・PR・コメント・レビュー・起動の、作られた・閉じた・マージされた時刻がある。
// それより後のものを外し、状態をその時刻のものに戻せば、t の姿になる。
// 戻せないもの：ラベル（付いた時刻が raw にない。いまのラベルのまま）、すでに閉じた develop へのPRの立場（raw にない）。

const ms = (s) => (s ? Date.parse(s) : NaN)
const upTo = (s, t) => {
  const x = ms(s)
  return !Number.isNaN(x) && x <= t
}

/** raw の中の出来事の時刻（ミリ秒、古い順、重なりなし）。再生のこまになる。 */
export function momentsOf(raw) {
  const ts = new Set()
  const add = (s) => {
    const x = ms(s)
    if (!Number.isNaN(x)) ts.add(x)
  }
  for (const i of raw.issues) {
    add(i.created_at)
    add(i.closed_at)
    add(i.pull_request?.merged_at)
  }
  for (const c of [...raw.comments, ...raw.reviewComments]) add(c.created_at)
  for (const d of Object.values(raw.prs || {})) for (const r of d.reviews || []) add(r.submitted_at)
  const since = ms(raw.since)
  return [...ts].filter((x) => Number.isNaN(since) || x >= since).sort((a, b) => a - b)
}

/** 時刻 t（ミリ秒）の姿の raw。 */
export function rawAt(raw, t) {
  const at = new Date(t).toISOString()
  const issues = raw.issues
    .filter((i) => upTo(i.created_at, t))
    .map((i) => {
      const closed = upTo(i.closed_at, t)
      const merged = upTo(i.pull_request?.merged_at, t)
      const touched = [i.created_at, closed && i.closed_at, merged && i.pull_request.merged_at].filter(Boolean).sort().pop()
      return {
        ...i,
        state: closed ? 'closed' : 'open',
        closed_at: closed ? i.closed_at : null,
        updated_at: touched,
        ...(i.pull_request ? { pull_request: { ...i.pull_request, merged_at: merged ? i.pull_request.merged_at : null } } : {}),
      }
    })
  const keep = (rows, key = 'created_at') => rows.filter((r) => upTo(r[key], t))
  const prs = {}
  for (const [n, d] of Object.entries(raw.prs || {})) {
    prs[n] = {
      comments: keep(d.comments || []),
      reviews: keep(d.reviews || [], 'submitted_at'),
      commits: (d.commits || []).filter((c) => upTo(c.commit?.committer?.date, t)),
      files: d.files,
      carry: d.carry,
    }
  }
  const runs = raw.runs?.workflow_runs
    ? {
        ...raw.runs,
        workflow_runs: raw.runs.workflow_runs
          .filter((r) => upTo(r.run_started_at || r.created_at, t))
          .map((r) => (upTo(r.updated_at, t) ? r : { ...r, status: 'in_progress', conclusion: null })),
      }
    : raw.runs
  return {
    ...raw,
    fetchedAt: at,
    issues,
    comments: keep(raw.comments),
    reviewComments: keep(raw.reviewComments),
    developPRs: raw.developPRs.filter((p) => upTo(p.created_at, t)),
    prs,
    runs,
    iterations: keep(raw.iterations || []).map((i) => (upTo(i.closed_at, t) ? i : { ...i, closed_at: null })),
    estimates: Object.fromEntries(Object.entries(raw.estimates || {}).map(([n, rows]) => [n, keep(rows, 'at')])),
  }
}
