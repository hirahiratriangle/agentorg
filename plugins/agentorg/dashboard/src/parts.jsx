// 画面で共通に使う小さな部品と書き方。

export const PALETTE = ['#2a7ab8', '#c2572b', '#2f9461', '#8a56c2', '#b8862a', '#c23e72', '#2a9aa3', '#6b7b2a', '#5a62c9', '#a3542a', '#3d8a8a', '#9a4ab0']
export const KIND = { issue: 'Issue', pr: 'PR', comment: 'コメント', review: 'レビュー' }
export const STANCE_MARK = { 賛成: '○', 反対: '×', 意見なし: '－' }
export const STATE_CLASS = { マージできる: 'ok', 反対あり: 'bad', 検討待ち: 'wait', 賛成なし: 'wait', 名乗りなし: 'muted', 確かめられない: 'bad' }
export const THREAD_STATE = { open: ['開いている', 'ok'], closed: ['閉じた', 'muted'], merged: ['マージ済み', 'merged'] }
// 目立たせるラベル（部隊が付けるもの）
export const LABEL_CLASS = { 担当中: 'live', 停止中: 'bad', 意見割れ: 'bad', 人間への問い: 'wait', 受け入れ待ち: 'ok', エージェント起票: 'muted' }

export const fmt = (iso) => {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

// 経過は「その時刻」から数える（ライブは今、再生は録画した時刻）
export const ago = (iso, now) => {
  if (!iso) return ''
  const m = Math.round((Date.parse(now) - Date.parse(iso)) / 60000)
  if (m < 1) return 'いま'
  if (m < 60) return `${m}分前`
  if (m < 60 * 24) return `${Math.round(m / 60)}時間前`
  return `${Math.round(m / 1440)}日前`
}

export function Who({ name, color }) {
  return (
    <span className="who" style={{ '--c': color }}>
      {name}
    </span>
  )
}

/** 名前の頭文字の丸。人間は「人」。 */
export function Avatar({ name, color, size = 32 }) {
  return (
    <span className="avatar" style={{ '--c': color, width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">
      {name === '人間' ? '人' : name.slice(0, 1).toUpperCase()}
    </span>
  )
}
