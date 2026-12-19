// 活動の記録（records の usage/。allocate.py が起動ごとに書く）を集計する。画面にも GitHub にもよらない。
import { parseJsonl } from './org.js'
import { jstDay } from './snapshot.js'

/** 重ねる順と色の順。色はモデルに付き、並べかえても変わらない（styles.css の --m-…） */
export const MODELS = ['haiku', 'sonnet', 'opus']
export const COUNTS = ['runs', 'minutes', 'tools', 'writes', 'points']

/** 期間の中の行。時刻のない行（1.18 のもの）は使わない。 */
export function usageRows(texts, sinceMs, asOfMs) {
  return texts
    .flatMap((t) => parseJsonl(t))
    .filter((r) => MODELS.includes(r.model) && Date.parse(r.time) >= sinceMs && Date.parse(r.time) <= asOfMs)
    .map((r) => ({ ...r, day: jstDay(r.time), ...Object.fromEntries(COUNTS.map((k) => [k, Number(r[k]) || 0])) }))
}

/** keyOf ごとの合計。by はモデルごとの点。 */
export function sumBy(rows, keyOf) {
  const out = new Map()
  for (const r of rows) {
    const key = keyOf(r)
    const x = out.get(key) || { key, by: Object.fromEntries(MODELS.map((m) => [m, 0])), ...Object.fromEntries(COUNTS.map((k) => [k, 0])) }
    for (const k of COUNTS) x[k] += r[k]
    x.by[r.model] += r.points
    out.set(key, x)
  }
  return [...out.values()]
}

/** 日ごとの合計（古い順。動かなかった日も 0 で入れる）。 */
export function byDay(rows) {
  const sums = new Map(sumBy(rows, (r) => r.day).map((x) => [x.key, x]))
  const days = [...sums.keys()].sort()
  if (!days.length) return []
  const empty = { by: Object.fromEntries(MODELS.map((m) => [m, 0])), ...Object.fromEntries(COUNTS.map((k) => [k, 0])) }
  const out = []
  for (let t = Date.parse(days[0]); t <= Date.parse(days[days.length - 1]); t += 86400e3) {
    const key = new Date(t).toISOString().slice(0, 10)
    out.push(sums.get(key) || { key, ...empty })
  }
  return out
}
