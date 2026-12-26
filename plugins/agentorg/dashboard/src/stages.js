// 反復ごとの集計（一式の .github/scripts/allocate.py の stages・by_stage と同じ区切り。変えるときは両方）
import { MODELS, activeMinutes, sumBy } from './usage.js'

export const ITERATION = /^\s*【youken】\s*反復/
export const ESTIMATE = /^\s*【youken】\s*見立て[：:]/

/** 段階：[{ name, from, to }]。反復の Issue を閉じた時で区切る（次の反復の計画は、次の反復に入れる）。反復がなければ空 */
export function stagesOf(iterations, goal) {
  const mine = iterations
    .filter((i) => ITERATION.test(i.title) && new RegExp(`#${goal}(?!\\d)`).test(`${i.title}\n${i.body || ''}`))
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
  if (!mine.length) return []
  let from = Date.parse(mine[0].created_at)
  const out = [{ name: '計画（反復 1 の前）', from: -Infinity, to: from }]
  mine.forEach((it, i) => {
    const to = it.closed_at ? Date.parse(it.closed_at) : Infinity
    const n = /反復\s*(\d+)/.exec(it.title)?.[1] || i + 1
    out.push({ name: `反復 ${n}${i ? '（計画から）' : ''}`, from, to })
    from = to
  })
  if (from !== Infinity) out.push({ name: '受け入れとその後', from, to: Infinity })
  return out
}

/** 段階ごとの合計。起動は、始まった時の段階に入れる。rows は usageRows のうち、その制作のもの */
export function stageRows(rows, iterations, goal) {
  const began = new Map()
  for (const r of rows) began.set(r.run_id, Math.min(began.get(r.run_id) ?? Infinity, Date.parse(r.time)))
  const empty = { points: 0, by: Object.fromEntries(MODELS.map((m) => [m, 0])) }
  return stagesOf(iterations, goal).map((s) => {
    const mine = rows.filter((r) => began.get(r.run_id) >= s.from && began.get(r.run_id) < s.to)
    return { ...empty, ...sumBy(mine, () => s.name)[0], name: s.name, wakes: new Set(mine.map((r) => r.run_id)).size, active: activeMinutes(mine) }
  })
}

/** いちばん新しい見立ての、使う量の見込み（点）。なければ null */
export function pointsOf(estimates) {
  const last = [...(estimates || [])].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).pop()
  const m = /見込み[^\d\n]{0,12}([\d,]+)\s*点/.exec(last?.body || '')
  return m ? Number(m[1].replaceAll(',', '')) : null
}
