// 録画のこまの名前と、同じ姿かどうかの見分け方（ブラウザにも Node にもよらない）。
// こまは records ブランチの snapshots/〈日本時間の日付〉/〈UTC の時刻〉-〈中身の要約の頭 12 字〉.json.gz に残る。

export const SNAPSHOTS = 'snapshots'

/** 中身の要約に使う部分：読んだ時刻とそこから数えた期間の始まりを除く（同じ姿なら同じになる）。 */
export function digestBody(raw) {
  const { fetchedAt, since, ...rest } = raw // eslint-disable-line no-unused-vars
  return JSON.stringify(rest)
}

/** 日本時間の日付（YYYY-MM-DD）。wakes/ と同じ区切り。 */
export function jstDay(iso) {
  return new Date(Date.parse(iso) + 9 * 3600e3).toISOString().slice(0, 10)
}

/** こまの置き場所。 */
export function snapshotPath(iso, digest) {
  const stamp = iso.replace(/\.\d+Z$/, 'Z').replace(/:/g, '-')
  return `${SNAPSHOTS}/${jstDay(iso)}/${stamp}-${digest.slice(0, 12)}.json.gz`
}

/** こまの名前から時刻と要約の頭を読む。読めなければ { at: null }。 */
export function parseSnapshotName(name) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z-([0-9a-f]{12})\.json\.gz$/.exec(name)
  if (!m) return { at: null }
  return { at: `${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`, digest: m[5] }
}
