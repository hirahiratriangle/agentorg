// 活動：制作（作りたいもの）ごとに、誰が、どのモデルで、どれだけ動いたか（records の usage/）。
// いちばん上は総作業時間（部隊が実際に動いていた時間。止まっていた間は入らない）で、全体と、選んだ制作の分。
// 上の表で制作を選ぶと、総作業時間の右側と、下のエージェントとモデルの表がその制作のものになる。はじめは、いちばん新しい制作。
import { useState } from 'react'
import { Who, fmt } from './parts.jsx'
import { pointsOf, stageRows } from './stages.js'
import { MODELS, activeMinutes, byGoal, hoursText, sumBy } from './usage.js'

const NAME = { haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus' }
const num = (x) => (x > 0 && x < 1 ? '1 未満' : Math.round(x).toLocaleString('ja-JP'))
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

/** 積み重ねの帯。長さは max に対する割合。 */
function Stack({ row, max, label }) {
  const parts = MODELS.filter((m) => row.by[m] > 0)
  const text = `${label}　${num(row.points)} 点${parts.map((m) => `\n${NAME[m]}　${num(row.by[m])} 点`).join('')}`
  return (
    <div className="stack" tabIndex={0} role="img" aria-label={text.replaceAll('\n', '、')} data-tip={text}>
      <div className="stack-bar" style={{ width: `${max ? (row.points / max) * 100 : 0}%` }}>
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
    <th className="n" title="エージェントそれぞれが動いた時間の合計">分</th>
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
  const [picked, setPicked] = useState(null)
  if (!data.usage.length) return <section className="muted">記録はありません。</section>
  const goals = byGoal(data.usage)
  const goal = goals.find((g) => g.key === picked) || goals[0]
  const goalMax = Math.max(...goals.map((g) => g.points))
  const rows = data.usage.filter((r) => r.goal === goal.key)
  const total = goal.points
  const most = (a, b) => b.points - a.points
  const agents = sumBy(rows, (r) => r.agent).sort(most)
  const agentMax = agents[0].points
  const combo = (r) => `${NAME[r.model]}・${r.effort}`
  const combos = sumBy(rows, combo).sort(most)
  const stages = goal.key ? stageRows(rows, data.iterations, goal.key) : []
  const plan = goal.key ? pointsOf(data.estimates[goal.key]) : null
  const nameOf = (g) => (g.key ? `#${g.key} ${g.title}` : '制作の外')
  return (
    <>
      <section>
        <h2 title="部隊が実際に動いていた時間。利用上限などで止まっていた間は含まない">総作業時間</h2>
        <dl className="totals">
          <div>
            <dt>全体</dt>
            <dd>{hoursText(activeMinutes(data.usage))}</dd>
          </div>
          <div>
            <dt>{nameOf(goal)}</dt>
            <dd>{hoursText(activeMinutes(rows))}</dd>
          </div>
        </dl>
      </section>
      <section className="scroll">
        <h2 className="with-legend">
          <span>制作</span>
          <Legend />
        </h2>
        <table>
          <thead>
            <tr>
              <th></th>
              <th></th>
              <th className="wide"></th>
              <th className="n">起動</th>
              <Heads />
            </tr>
          </thead>
          <tbody>
            {goals.map((g) => (
              <tr key={g.key} className={g === goal ? 'picked' : ''}>
                <th className="goal-name">
                  <button className="plain" aria-pressed={g === goal} onClick={() => setPicked(g.key)}>
                    {nameOf(g)}
                  </button>
                </th>
                <td className="small muted nowrap">
                  {fmt(g.from)} 〜 {fmt(g.to)}
                </td>
                <td>
                  <Stack row={g} max={goalMax} label={nameOf(g)} />
                </td>
                <td className="n">{g.wakes}</td>
                <Cells x={g} />
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {(stages.length > 0 || plan !== null) && (
        <section className="scroll">
          <h2>反復</h2>
          {plan !== null && (
            <dl className="totals">
              <div>
                <dt>使った量</dt>
                <dd>{num(total)} 点</dd>
              </div>
              <div>
                <dt>部隊の見込み</dt>
                <dd>{num(plan)} 点</dd>
              </div>
            </dl>
          )}
          {stages.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th></th>
                  <th className="wide"></th>
                  <th className="n">起動</th>
                  <th className="n" title="部隊が実際に動いていた時間">
                    時間
                  </th>
                  <th className="n" title={POINT}>
                    点
                  </th>
                </tr>
              </thead>
              <tbody>
                {stages.map((s) => (
                  <tr key={s.name}>
                    <th className="nowrap">{s.name}</th>
                    <td>
                      <Stack row={s} max={Math.max(...stages.map((x) => x.points))} label={s.name} />
                    </td>
                    <td className="n">{s.wakes}</td>
                    <td className="n nowrap">{hoursText(s.active)}</td>
                    <td className="n">{num(s.points)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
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
