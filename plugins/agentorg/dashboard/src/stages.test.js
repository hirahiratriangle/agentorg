import test from 'node:test'
import assert from 'node:assert/strict'
import { pointsOf, stageRows, stagesOf } from './stages.js'
import { usageRows } from './usage.js'

// 一式の test_allocate.py の「反復ごとの表」と同じ例
const at = (h, m = 0) => `2026-12-18T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00Z`
const its = [
  { number: 9, title: '【youken】反復 1：動く（#7）', body: '', created_at: at(2), closed_at: at(5) },
  { number: 12, title: '【youken】反復 2：足す', body: '作りたいもの #7', created_at: at(6), closed_at: at(8) },
  { number: 13, title: '【youken】反復 1：別のもの（#70）', body: '', created_at: at(1), closed_at: at(2) },
]
const use = (run_id, h, agent, points) => JSON.stringify({ run_id, time: at(h, 30), goal: 7, agent, model: 'sonnet', points, minutes: 10, active: 10 })
const rows = usageRows([[use('1', 1, 'a', 5), use('2', 4, 'a', 7), use('2', 4, 'b', 3), use('3', 5, 'a', 11), use('4', 9, 'b', 2)].join('\n')], Infinity)

test('反復の Issue を閉じた時で区切る', () => {
  assert.deepEqual(stageRows(rows, its, 7).map((s) => [s.name, s.wakes, s.active, s.points]), [
    ['計画（反復 1 の前）', 1, 10, 5],
    ['反復 1', 1, 10, 10],
    ['反復 2（計画から）', 1, 10, 11],
    ['受け入れとその後', 1, 10, 2],
  ])
})

test('閉じていない反復のあとの段階はなく、反復がなければ空', () => {
  assert.deepEqual(stagesOf([{ ...its[0], closed_at: null }], 7).map((s) => s.name), ['計画（反復 1 の前）', '反復 1'])
  assert.deepEqual(stageRows(rows, [], 7), [])
})

test('いちばん新しい見立ての点を読む', () => {
  assert.equal(pointsOf([{ at: at(3), body: '【youken】見立て：\n使う量の見込み：1,500 点' }, { at: at(1), body: '見込み：700 点' }]), 1500)
  assert.equal(pointsOf([{ at: at(3), body: '【youken】見立て：小さく' }]), null)
  assert.equal(pointsOf(undefined), null)
})
