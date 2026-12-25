import test from 'node:test'
import assert from 'node:assert/strict'
import { activeMinutes, byGoal, hoursText, sumBy, usageRows } from './usage.js'

const row = (time, goal, agent, model, points, run_id = time) =>
  JSON.stringify({ run_id, time, goal, goal_title: goal && `作る${goal}`, agent, model, effort: 'high', runs: 1, minutes: 2, tools: 3, writes: 1, output: 10, points })
const text = [
  row('2026-12-18T23:30:00+09:00', 1, 'jissou', 'opus', 20, 'a'),
  row('2026-12-18T23:30:00+09:00', 1, 'youken', 'sonnet', 5, 'a'),
  row('2026-12-19T00:10:00+09:00', 1, 'jissou', 'sonnet', 2),
  row('2026-12-20T09:00:00+09:00', null, 'youken', 'sonnet', 3),
  row('2026-12-21T09:00:00+09:00', 24, 'youken', 'sonnet', 4),
  row('2026-12-23T09:00:00+09:00', 24, 'youken', 'sonnet', 99),
  JSON.stringify({ agent: 'youken', model: 'sonnet', points: 99 }),
].join('\n')
const rows = usageRows([text], Date.parse('2026-12-21T12:00:00Z'))

test('その時刻より後と、時刻のない行は数えない', () => {
  assert.deepEqual(rows.map((r) => r.points), [20, 5, 2, 3, 4])
})

test('制作ごとに分け、新しい順に並べ、制作の外は最後に置く', () => {
  assert.deepEqual(byGoal(rows).map((g) => [g.key, g.title, g.points, g.wakes]), [[24, '作る24', 4, 1], [1, '作る1', 27, 2], [0, '', 3, 1]])
  assert.equal(byGoal(rows)[1].to, '2026-12-19T00:10:00+09:00')
  assert.deepEqual(byGoal([]), [])
})

test('エージェントごとに合計し、モデルごとの点を持つ', () => {
  const [jissou] = sumBy(rows, (r) => r.agent)
  assert.deepEqual([jissou.key, jissou.runs, jissou.minutes, jissou.points, jissou.by], ['jissou', 2, 4, 22, { haiku: 0, sonnet: 2, opus: 20 }])
})

test('総作業時間は、起動ごとに動いていた時間を 1 回だけ足す', () => {
  const r = (run_id, minutes, active) => ({ run_id, minutes, active })
  assert.equal(activeMinutes([r('a', 5, 7.5), r('a', 6, 7.5), r('b', 3, 3)]), 10.5)
  assert.equal(activeMinutes([r('a', 5), r('a', 6), r('b', 3, 3)]), 9) // active のない前の記録は、いちばん長い体
  assert.equal(activeMinutes(rows), 8)
  assert.equal(activeMinutes([]), 0)
  assert.deepEqual([0, 25.4, 59.6, 60, 805.2, 60000].map(hoursText), ['0分', '25分', '1時間', '1時間', '13時間25分', '1,000時間'])
})
