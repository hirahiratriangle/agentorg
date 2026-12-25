// 活動の記録（records の usage/。allocate.py が起動ごとに書く）を集計する。画面にも GitHub にもよらない。
import { parseJsonl } from './org.js'

/** 重ねる順と色の順。色はモデルに付き、並べかえても変わらない（styles.css の --m-…） */
export const MODELS = ['haiku', 'sonnet', 'opus']
export const COUNTS = ['runs', 'minutes', 'tools', 'writes', 'points']

/** その時刻までの行。時刻のない行（1.18 のもの）は使わない。goal は制作の番号（0 は制作の外）。 */
export function usageRows(texts, asOfMs) {
  return texts
    .flatMap((t) => parseJsonl(t))
    .filter((r) => MODELS.includes(r.model) && Date.parse(r.time) <= asOfMs)
    .map((r) => ({ ...r, goal: Number(r.goal) || 0, ...Object.fromEntries(COUNTS.map((k) => [k, Number(r[k]) || 0])) }))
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

/**
 * 総作業時間（分）：部隊が実際に動いていた時間。同時に動いていた分は 1 回だけ数え、利用上限などで止まっていた間は入らない。
 * 起動ごとの値（active。allocate.py が、その起動のどの行にも同じ値を書く）を、起動ごとに 1 回足す。
 * active のない前の記録は、いちばん長く動いたエージェントの時間とみなす
 */
export function activeMinutes(rows) {
  const by = new Map()
  for (const r of rows) by.set(r.run_id, Math.max(by.get(r.run_id) || 0, Number(r.active) || r.minutes))
  return [...by.values()].reduce((a, b) => a + b, 0)
}

/** 分を「13時間25分」の形にする。1 時間に満たなければ「25分」。 */
export function hoursText(minutes) {
  const m = Math.round(minutes)
  const h = Math.floor(m / 60)
  return h ? `${h.toLocaleString('ja-JP')}時間${m % 60 ? `${m % 60}分` : ''}` : `${m}分`
}

/** 制作ごとの合計（新しい順。制作の外は最後）。from・to は最初と最後の起動の時刻、wakes は起動の数。 */
export function byGoal(rows) {
  return sumBy(rows, (r) => r.goal)
    .map((x) => {
      const mine = rows.filter((r) => r.goal === x.key)
      const times = mine.map((r) => r.time).sort((a, b) => Date.parse(a) - Date.parse(b))
      return {
        ...x,
        title: mine.find((r) => r.goal_title)?.goal_title || '',
        from: times[0],
        to: times[times.length - 1],
        wakes: new Set(mine.map((r) => r.run_id)).size,
      }
    })
    .sort((a, b) => !a.key - !b.key || b.key - a.key)
}
