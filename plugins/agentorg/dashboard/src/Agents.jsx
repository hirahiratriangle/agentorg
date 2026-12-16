// 自己紹介：10体のエージェントのカードと、部隊の動き（宛先・起動・止められた操作）。
// カードの「会話を見る」で、トップの会話をそのエージェントだけにする。
import { HUMAN } from './org.js'
import { Avatar, KIND, Who, ago, fmt } from './parts.jsx'

/** 自己紹介の文：定義の description から、全員に共通の「起動される」の文を除く。 */
const intro = (text) =>
  text
    .split('。')
    .filter((t) => t.trim() && !t.includes('全員を起動して'))
    .map((t) => `${t}。`)
    .join('')

export default function Agents({ data, colors, names, activity, unanswered, guardBy, days, onTalk }) {
  const wakeById = Object.fromEntries(data.wakes.map((w) => [String(w.run_id), w]))
  // 取り消し（後から来た起動に譲った）・起こさず（入口で止めた）は数だけ出す
  const shownRuns = data.runs.filter((r) => !['cancelled', 'skipped'].includes(r.conclusion))
  const hiddenRuns = data.runs.length - shownRuns.length
  return (
    <>
      <div className="intro">
        {data.agents.map((a) => {
          const act = activity[a.name] || { count: 0, to: {}, from: {} }
          const toN = Object.values(act.to).reduce((s, n) => s + n, 0)
          const fromN = Object.values(act.from).reduce((s, n) => s + n, 0)
          const waitN = unanswered.filter((q) => q.waiting === a.name).length
          return (
            <article key={a.name} className="card" style={{ '--c': colors[a.name] }}>
              <div className="card-head">
                <Avatar name={a.name} color={colors[a.name]} size={48} />
                <div>
                  <h3>{a.name}</h3>
                  <p className="muted small">
                    {a.enneagram || '—'}
                    {a.model && ` ・ ${a.model}`}
                  </p>
                </div>
              </div>
              <p className="card-role">{intro(a.description)}</p>
              <div className="stats">
                <span>
                  <b>{act.count}</b> 件
                </span>
                <span title="【宛先：…】で問いかけた数・問いかけられた数">
                  → {toN} ／ ← {fromN}
                </span>
                {waitN ? <span className="wait-text" title="問いかけられた場所でまだ応えていない問いかけ（第7条）">未応 {waitN}</span> : null}
                {guardBy[a.name] ? <span className="bad-text" title="guard.py に止められた回数（records の guard/）">止 {guardBy[a.name]}</span> : null}
              </div>
              <p className="last small">{act.last ? `${ago(act.last.at, data.asOf)}：${KIND[act.last.kind]} #${act.last.number ?? ''}` : `直近${days}日の動きなし`}</p>
              <button onClick={() => onTalk(a.name)}>会話を見る</button>
            </article>
          )
        })}
      </div>

      <div className="grid3">
        <section>
          <h2>
            宛先 <small>【宛先：…】の数。行が出した側</small>
          </h2>
          <table className="matrix">
            <thead>
              <tr>
                <th></th>
                {names.map((n) => (
                  <th key={n} className="vert">
                    <Who name={n} color={colors[n]} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...names, HUMAN].map((from) => {
                const row = from === HUMAN ? Object.fromEntries(names.map((n) => [n, activity[n]?.from[HUMAN] || 0])) : activity[from]?.to || {}
                return (
                  <tr key={from}>
                    <th>
                      <Who name={from} color={colors[from]} />
                    </th>
                    {names.map((to) => {
                      const v = row[to] || 0
                      return (
                        <td key={to} className="cell" style={{ background: v ? `color-mix(in srgb, ${colors[from] === 'var(--muted)' ? '#888' : colors[from]} ${Math.min(20 + v * 15, 85)}%, transparent)` : undefined }}>
                          {v || ''}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>

        <section>
          <h2>
            起動 <small>agents.yml の実行と、records の wakes/</small>
          </h2>
          <table className="runs">
            <thead>
              <tr>
                <th>始まり</th>
                <th>きっかけ</th>
                <th>状態</th>
                <th>往復</th>
                <th>分</th>
                <th>止</th>
              </tr>
            </thead>
            <tbody>
              {shownRuns.slice(0, 12).map((r) => {
                const w = wakeById[String(r.id)] || {}
                const errs = w.errors?.length || 0
                return (
                  <tr key={r.id}>
                    <td>
                      <a href={r.html_url} target="_blank" rel="noreferrer">
                        {fmt(r.run_started_at || r.created_at)}
                      </a>
                    </td>
                    <td className="small">{r.event}</td>
                    <td>
                      <span className={`pill tiny ${r.status !== 'completed' ? 'live' : r.conclusion === 'success' ? (errs ? 'bad' : 'ok') : r.conclusion === 'skipped' ? 'muted' : r.conclusion === 'cancelled' ? 'muted' : 'bad'}`} title={errs ? w.errors.join('\n') : ''}>
                        {r.status !== 'completed' ? '動いている' : errs ? `エラー ${errs}` : { success: '終わった', skipped: '起こさず', cancelled: '取り消し', failure: '失敗' }[r.conclusion] || r.conclusion}
                      </span>
                    </td>
                    <td>{w.rounds ?? (w.end ? 1 : '')}</td>
                    <td>{w.minutes ?? ''}</td>
                    <td>{w.guard_stops || ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {hiddenRuns > 0 && <p className="muted small">取り消し・起こさずの {hiddenRuns} 件は省いた（直近 {data.runs.length} 件のうち）</p>}
          {data.runs.length === 0 && <p className="muted">実行を読めませんでした（agents.yml がない、またはトークンに Actions を読む権限がない）。</p>}
        </section>

        <section>
          <h2>
            guard に止められた <small>records の guard/。直近{days}日・新しい順</small>
          </h2>
          <ul className="guard">
            {data.guard.slice(0, 12).map((g, i) => (
              <li key={i} className="small">
                <Who name={g.agent || '親'} color={colors[g.agent] || 'var(--muted)'} /> <b>{g.article}</b> {g.reason}
                <span className="muted"> ・ {fmt(g.time)}</span>
              </li>
            ))}
            {data.guard.length === 0 && <li className="muted small">記録はありません。</li>}
          </ul>
        </section>
      </div>
    </>
  )
}
