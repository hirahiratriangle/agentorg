// 活動：誰が、どのモデルで、どれだけ動いたか（records の usage/）。
import { useState } from 'react'
import { Who } from './parts.jsx'
import { MODELS, byDay, sumBy } from './usage.js'

const NAME = { haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus' }
const num = (x) => (x > 0 && x < 1 ? '1 未満' : Math.round(x).toLocaleString('ja-JP'))
const md = (day) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`
const POINT = '1 点は、Sonnet・medium で 1 体が 1 回動いたときの平均'

function Legend() {
  return (
    <span className="legend">
      {MODELS.map((m) => (
        <span key={m}>
          <i style={{ background: `var(--m-${m})` }} />
          {NAME[m]}
        </span>
      ))}
    </span>
  )
}

/** 積み重ねの帯。vertical なら縦。長さは max に対する割合。 */
function Stack({ row, max, vertical, label }) {
  const parts = MODELS.filter((m) => row.by[m] > 0)
  const side = vertical ? 'height' : 'width'
  const text = `${label}　${num(row.points)} 点${parts.map((m) => `\n${NAME[m]}　${num(row.by[m])} 点`).join('')}`
  return (
    <div className={`stack ${vertical ? 'v' : 'h'}`} tabIndex={0} role="img" aria-label={text.replaceAll('\n', '、')} data-tip={text}>
      <div className="stack-bar" style={{ [side]: `${max ? (row.points / max) * 100 : 0}%` }}>
        {parts.map((m) => (
          <span key={m} style={{ background: `var(--m-${m})`, flexGrow: (row.by[m] / row.points) * 100 }} />
        ))}
      </div>
    </div>
  )
}

const Cells = ({ x }) => (
  <>
    <td className="n">{num(x.runs)}</td>
    <td className="n">{num(x.minutes)}</td>
    <td className="n">{num(x.tools)}</td>
    <td className="n">{num(x.writes)}</td>
    <td className="n">{num(x.points)}</td>
  </>
)
const Heads = () => (
  <>
    <th className="n">回</th>
    <th className="n">分</th>
    <th className="n">道具</th>
    <th className="n" title="Issue・PR を作る、コメントする、レビューする、マージするなどのコマンドの数">
      書き込み
    </th>
    <th className="n" title={POINT}>
      点
    </th>
  </>
)

export default function Activity({ data, colors, names }) {
  const [open, setOpen] = useState(null)
  const rows = data.usage
  if (!rows.length) return <section className="muted">記録はありません。</section>
  const days = byDay(rows)
  const dayMax = Math.max(...days.map((d) => d.points))
  const total = rows.reduce((s, r) => s + r.points, 0)
  const most = (a, b) => b.points - a.points
  const agents = sumBy(rows, (r) => r.agent).sort(most)
  const agentMax = agents[0].points
  const combo = (r) => `${NAME[r.model]}・${r.effort}`
  const combos = sumBy(rows, combo).sort(most)
  return (
    <>
      <section>
        <h2 className="with-legend">
          <span title={POINT}>日ごとの量（点）</span>
          <Legend />
        </h2>
        <div className="days">
          {days.map((d) => (
            <div key={d.key} className="day">
              <span className="small">{d.points ? num(d.points) : ''}</span>
              <Stack row={d} max={dayMax} vertical label={md(d.key)} />
              <span className="small muted">{md(d.key)}</span>
            </div>
          ))}
        </div>
      </section>
      <div className="cols activity">
        <section className="scroll">
          <h2>エージェント</h2>
          <table>
            <thead>
              <tr>
                <th></th>
                <th className="wide"></th>
                <Heads />
              </tr>
            </thead>
            <tbody>
              {agents.flatMap((a) => [
                <tr key={a.key}>
                  <th>
                    <button className="plain" aria-expanded={open === a.key} onClick={() => setOpen(open === a.key ? null : a.key)}>
                      <Who name={a.key} color={names.includes(a.key) ? colors[a.key] : 'var(--muted)'} />
                    </button>
                  </th>
                  <td>
                    <Stack row={a} max={agentMax} label={a.key} />
                  </td>
                  <Cells x={a} />
                </tr>,
                ...(open === a.key
                  ? sumBy(rows.filter((r) => r.agent === a.key), combo)
                      .sort(most)
                      .map((c) => (
                        <tr key={`${a.key}/${c.key}`} className="sub-row">
                          <td></td>
                          <td className="small">{c.key}</td>
                          <Cells x={c} />
                        </tr>
                      ))
                  : []),
              ])}
            </tbody>
          </table>
        </section>
        <section className="scroll">
          <h2>モデル・考える深さ</h2>
          <table>
            <thead>
              <tr>
                <th></th>
                <Heads />
                <th className="n">割合</th>
              </tr>
            </thead>
            <tbody>
              {combos.map((c) => (
                <tr key={c.key}>
                  <th>{c.key}</th>
                  <Cells x={c} />
                  <td className="n">{total ? Math.round((c.points / total) * 100) : 0}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </>
  )
}
