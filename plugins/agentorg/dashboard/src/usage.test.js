import test from 'node:test'
import assert from 'node:assert/strict'
import { byDay, sumBy, usageRows } from './usage.js'

const row = (time, agent, model, points, extra = {}) =>
  JSON.stringify({ run_id: '1', time, agent, model, effort: 'high', runs: 1, minutes: 2, tools: 3, writes: 1, output: 10, points, ...extra })
const text = [
  row('2026-12-18T23:30:00+09:00', 'jissou', 'opus', 20),
  row('2026-12-19T00:10:00+09:00', 'jissou', 'sonnet', 2),
  row('2026-12-21T09:00:00+09:00', 'youken', 'sonnet', 3),
  row('2026-12-01T09:00:00+09:00', 'youken', 'sonnet', 99),
  JSON.stringify({ agent: 'youken', model: 'sonnet', points: 99 }),
].join('\n')
const rows = usageRows([text], Date.parse('2026-12-10T00:00:00Z'), Date.parse('2026-12-21T12:00:00Z'))

test('期間の外と、時刻のない行は数えない', () => {
  assert.deepEqual(rows.map((r) => r.points), [20, 2, 3])
})

test('日本時間の日ごとに分け、動かなかった日も並べる', () => {
  assert.deepEqual(byDay(rows).map((d) => [d.key, d.points]), [['2026-12-18', 20], ['2026-12-19', 2], ['2026-12-20', 0], ['2026-12-21', 3]])
  assert.deepEqual(byDay([]), [])
})

test('エージェントごとに合計し、モデルごとの点を持つ', () => {
  const [jissou] = sumBy(rows, (r) => r.agent)
  assert.deepEqual([jissou.key, jissou.runs, jissou.minutes, jissou.points, jissou.by], ['jissou', 2, 4, 22, { haiku: 0, sonnet: 2, opus: 20 }])
})
