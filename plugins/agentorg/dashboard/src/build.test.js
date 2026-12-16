import test from 'node:test'
import assert from 'node:assert/strict'
import { RAW_VERSION, build } from './build.js'

// 録画（raw）から、その時刻の様子を組み立てる。ライブも同じ build を通る
const raw = {
  version: RAW_VERSION,
  fetchedAt: '2026-12-20T12:00:00Z',
  since: '2026-12-06T12:00:00Z',
  constitution: '# 憲法 v1.0\n',
  kit: '{"title":"確かめ用","version":"1.1.0"}',
  agentFiles: [
    { name: 'jissou', text: '---\nname: jissou\ndescription: 実装する。コードを書く\nmodel: sonnet\n---\nエニアグラム：タイプ5\n' },
    { name: 'youken', text: '---\nname: youken\ndescription: 要件を整理する\n---\n' },
  ],
  enabled: { name: 'AGENTS_ENABLED', value: 'true' },
  runs: { workflow_runs: [{ id: 7, status: 'completed', conclusion: 'success' }] },
  wakes: ['{"run_id":7,"phase":"start","time":"2026-12-20T11:00:00Z"}\n'],
  guard: ['{"time":"2026-12-20T11:30:00Z","agent":"jissou"}\n{"time":"2026-12-01T00:00:00Z","agent":"jissou"}\n'],
  issues: [
    { number: 1, title: '家計簿を作りたい', body: '', created_at: '2026-12-19T00:00:00Z', updated_at: '2026-12-20T00:00:00Z', html_url: 'u1' },
    { number: 2, title: '【youken】要件 #1', body: '', created_at: '2026-12-20T01:00:00Z', updated_at: '2026-12-20T01:00:00Z', html_url: 'u2' },
    { number: 3, title: '古い', body: '', created_at: '2026-12-07T00:00:00Z', updated_at: '2026-12-07T00:00:00Z', html_url: 'u3' },
  ],
  comments: [
    { body: '【jissou】【宛先：youken】確かめたい', created_at: '2026-12-20T02:00:00Z', issue_url: 'x/issues/2', html_url: 'c1' },
  ],
  reviewComments: [],
  developPRs: [],
  prs: {},
}

test('その時刻から数えた期間で組み立てる', () => {
  const d = build(raw, { days: 3, asOf: '2026-12-20T12:00:00Z' })
  assert.deepEqual(d.agents.map((a) => a.name), ['jissou', 'youken'])
  assert.equal(d.agents[0].enneagram, 'タイプ5')
  assert.equal(d.constitution, '1.0')
  assert.equal(d.kit.version, '1.1.0')
  assert.equal(d.enabled, 'true')
  assert.deepEqual(d.events.map((e) => [e.kind, e.who]), [['comment', 'jissou'], ['issue', 'youken'], ['issue', '人間']])
  assert.deepEqual(d.events[0].to, ['youken'])
  assert.deepEqual(d.wants.map((w) => [w.number, w.related.map((r) => r.number)]), [[1, [2]]])
  assert.equal(d.guard.length, 1)
  assert.equal(d.loadedAt, '2026-12-20T12:00:00Z')
  assert.deepEqual(d.threads.map((t) => [t.number, t.kind, t.title, t.who, t.want]), [
    [1, 'issue', '家計簿を作りたい', '人間', true],
    [2, 'issue', '要件 #1', 'youken', false],
  ])
  assert.equal(d.events[0].body, '【宛先：youken】確かめたい')
})

test('その時刻より後の出来事は出さない', () => {
  const d = build(raw, { days: 3, asOf: '2026-12-20T01:30:00Z' })
  assert.deepEqual(d.events.map((e) => e.kind), ['issue', 'issue'])
})

test('ちょうどその時刻の出来事も出す（ミリ秒の有無で比べ違えない）', () => {
  const d = build(raw, { days: 3, asOf: '2026-12-20T02:00:00.000Z' })
  assert.equal(d.events[0].kind, 'comment')
})

test('期間を広げると古いものも出る', () => {
  const d = build(raw, { days: 14, asOf: '2026-12-20T12:00:00Z' })
  assert.equal(d.events.length, 4)
})
