import test from 'node:test'
import assert from 'node:assert/strict'
import { RAW_VERSION, build } from './build.js'
import { momentsOf, rawAt } from './timeline.js'

const raw = {
  version: RAW_VERSION,
  fetchedAt: '2026-12-17T03:00:00.000Z',
  since: '2026-12-16T00:00:00.000Z',
  constitution: '', kit: null,
  agentFiles: [{ name: 'jissou', text: '' }, { name: 'youken', text: '' }],
  enabled: null, runs: null, wakes: [], guard: [],
  issues: [
    { number: 1, title: '作る', body: '', created_at: '2026-12-17T01:00:00Z', updated_at: '2026-12-17T02:30:00Z', closed_at: '2026-12-17T02:30:00Z', state: 'closed', html_url: 'i1' },
    { number: 2, title: '【jissou】実装', body: 'Closes #1', created_at: '2026-12-17T01:10:00Z', updated_at: '2026-12-17T02:00:00Z', closed_at: '2026-12-17T02:00:00Z', state: 'closed', html_url: 'p2', pull_request: { merged_at: '2026-12-17T02:00:00Z' } },
  ],
  comments: [
    { body: '【youken】賛成', created_at: '2026-12-17T01:20:00Z', issue_url: 'x/issues/2', html_url: 'c1' },
    { body: '【jissou】【宛先：youken】ありがとう', created_at: '2026-12-17T01:30:00Z', issue_url: 'x/issues/2', html_url: 'c2' },
  ],
  reviewComments: [], developPRs: [], prs: {},
}

test('出来事の時刻を古い順に並べる', () => {
  const m = momentsOf(raw).map((t) => new Date(t).toISOString().slice(11, 16))
  assert.deepEqual(m, ['01:00', '01:10', '01:20', '01:30', '02:00', '02:30'])
})

test('その時刻の姿に戻す：まだのものは出さず、状態も戻す', () => {
  const t = Date.parse('2026-12-17T01:25:00Z')
  const d = build(rawAt(raw, t), { days: 14, asOf: new Date(t).toISOString() })
  assert.deepEqual(d.events.map((e) => e.who), ['youken', 'jissou', '人間'])
  assert.deepEqual(d.threads.map((x) => [x.number, x.state]), [[1, 'open'], [2, 'open']])
})

test('マージと閉じた時刻を過ぎると、その姿になる', () => {
  const d = build(rawAt(raw, Date.parse('2026-12-17T02:10:00Z')), { days: 14, asOf: '2026-12-17T02:10:00.000Z' })
  assert.deepEqual(d.threads.map((x) => [x.number, x.state]), [[1, 'open'], [2, 'merged']])
  const e = build(rawAt(raw, Date.parse('2026-12-17T02:40:00Z')), { days: 14, asOf: '2026-12-17T02:40:00.000Z' })
  assert.equal(e.threads.find((x) => x.number === 1).state, 'closed')
})
