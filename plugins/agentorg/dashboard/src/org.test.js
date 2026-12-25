import test from 'node:test'
import assert from 'node:assert/strict'
import { unansweredOf, addresseesOf, basesOf, isLight, consentOf, frontmatter, speakerOf, stanceOf, wakesByRun, activityByAgent } from './org.js'

const AGENTS = ['chousei', 'hantai', 'jissou', 'youken']

test('名乗りはエージェントの名前のときだけ', () => {
  assert.equal(speakerOf('【youken】要件', AGENTS), 'youken')
  assert.equal(speakerOf('  【hantai】反対', AGENTS), 'hantai')
  assert.equal(speakerOf('【だれか】こんにちは', AGENTS), null)
  assert.equal(speakerOf('【宛先：youken】聞きたい', AGENTS), null)
  assert.equal(speakerOf('main を develop に取り込む', AGENTS), null)
})

test('宛先は複数・区切りいろいろ・重ねない', () => {
  assert.deepEqual(addresseesOf('【chousei】【宛先：youken・jissou】どう？ 【宛先:youken】', AGENTS), ['youken', 'jissou'])
  assert.deepEqual(addresseesOf('【宛先：youken、だれか】', AGENTS), ['youken'])
  assert.deepEqual(addresseesOf('宛先なし', AGENTS), [])
  assert.deepEqual(addresseesOf('jissou は「【宛先：youken】要件が出たら」と書いた。`【宛先：hantai】` も例', AGENTS), [])
})

test('立場は guard.py と同じ書き出し', () => {
  assert.deepEqual(stanceOf('【hantai】反対\n理由'), { name: 'hantai', stance: '反対' })
  assert.deepEqual(stanceOf('【kiroku】 意見なし'), { name: 'kiroku', stance: '意見なし' })
  assert.equal(stanceOf('賛成です【hantai】賛成'), null)
  assert.equal(stanceOf('【youken】反対への応え'), null)
})

const pr = { title: '【youken】要件', user: { login: 'acct' } }
const c = (at, body, login = 'acct') => ({ at, body, login })

test('全員が最後のコミットのあとに賛成ならマージできる', () => {
  const r = consentOf(pr, [c('2026-12-16T02:00:00Z', '【chousei】賛成'), c('2026-12-16T02:00:00Z', '【hantai】意見なし'), c('2026-12-16T02:01:00Z', '【jissou】賛成')], ['2026-12-16T01:00:00Z'], AGENTS)
  assert.equal(r.proposer, 'youken')
  assert.deepEqual(r.others, ['chousei', 'hantai', 'jissou'])
  assert.equal(r.state, 'マージできる')
})

test('コミットより前の立場は数えない', () => {
  const r = consentOf(pr, [c('2026-12-16T00:30:00Z', '【chousei】賛成'), c('2026-12-16T02:00:00Z', '【hantai】賛成'), c('2026-12-16T02:00:00Z', '【jissou】賛成')], ['2026-12-16T00:00:00Z', '2026-12-16T01:00:00Z'], AGENTS)
  assert.equal(r.state, '検討待ち')
  assert.deepEqual(r.missing, ['chousei'])
  assert.equal(r.before.chousei.stance, '賛成')
})

test('最後の立場が反対なら反対あり。取り下げれば消える', () => {
  const said = [c('2026-12-16T02:00:00Z', '【chousei】賛成'), c('2026-12-16T02:00:00Z', '【jissou】賛成'), c('2026-12-16T02:00:00Z', '【hantai】反対')]
  assert.equal(consentOf(pr, said, ['2026-12-16T01:00:00Z'], AGENTS).state, '反対あり')
  said.push(c('2026-12-16T03:00:00Z', '【hantai】意見なし'))
  assert.equal(consentOf(pr, said, ['2026-12-16T01:00:00Z'], AGENTS).state, 'マージできる')
})

test('別のアカウント・出した本人・知らない名前の立場は数えない', () => {
  const said = [c('2026-12-16T02:00:00Z', '【chousei】賛成', 'other'), c('2026-12-16T02:00:00Z', '【youken】賛成'), c('2026-12-16T02:00:00Z', '【zzz】賛成')]
  const r = consentOf(pr, said, ['2026-12-16T01:00:00Z'], AGENTS)
  assert.deepEqual(r.now, {})
  assert.equal(r.state, '検討待ち')
})

test('全員が意見なしなら賛成なし', () => {
  const said = ['chousei', 'hantai', 'jissou'].map((n) => c('2026-12-16T02:00:00Z', `【${n}】意見なし`))
  assert.equal(consentOf(pr, said, ['2026-12-16T01:00:00Z'], AGENTS).state, '賛成なし')
})

test('名乗りのないPRは名乗りなし', () => {
  assert.equal(consentOf({ title: 'main を develop に', user: { login: 'acct' } }, [], ['2026-12-16T01:00:00Z'], AGENTS).state, '名乗りなし')
})

test('wakes の start と end をまとめる', () => {
  const runs = wakesByRun([
    { phase: 'start', time: '2026-12-16T14:45:00+09:00', run_id: '1', event: 'workflow_dispatch' },
    { phase: 'end', time: '2026-12-16T14:47:58+09:00', run_id: '1', minutes: 2.9, errors: [] },
    { phase: 'start', time: '2026-12-16T15:52:41+09:00', run_id: '2', event: 'issues' },
  ])
  assert.equal(runs[0].run_id, '2')
  assert.equal(runs[0].end, undefined)
  assert.equal(runs[1].minutes, 2.9)
  assert.equal(runs[1].event, 'workflow_dispatch')
})

test('動きと宛先の集計', () => {
  const by = activityByAgent([
    { who: 'youken', at: '2026-12-16T01:00:00Z', to: ['jissou'] },
    { who: 'youken', at: '2026-12-16T02:00:00Z', to: [] },
    { who: '人間', at: '2026-12-16T03:00:00Z', to: ['youken'] },
  ], AGENTS)
  assert.equal(by.youken.count, 2)
  assert.equal(by.youken.last.at, '2026-12-16T02:00:00Z')
  assert.equal(by.youken.to.jissou, 1)
  assert.equal(by.jissou.from.youken, 1)
  assert.equal(by.youken.from['人間'], 1)
})

test('定義の頭を読む', () => {
  const f = frontmatter('---\nname: chousei\ndescription: "調整担当。日報を書く"\nmodel: haiku\n---\n# 本文')
  assert.equal(f.description, '調整担当。日報を書く')
  assert.equal(f.model, 'haiku')
})

test('問いかけられた場所で応えていない問いかけ（v0.9）', () => {
  const ev = [
    { who: 'jissou', at: '2026-12-16T01:00:00Z', number: 45, to: ['youken'] }, // 別の場所でだけ応えた
    { who: 'youken', at: '2026-12-16T02:00:00Z', number: 46, to: [] },
    { who: '人間', at: '2026-12-16T01:00:00Z', number: 50, to: ['hantai', 'chousei'] }, // hantai だけ応えた
    { who: 'hantai', at: '2026-12-16T03:00:00Z', number: 50, to: ['人間'] },
    { who: 'chousei', at: '2026-12-16T00:30:00Z', number: 50, to: [] }, // 問いかけより前の書き込みは応えではない
    { who: 'jissou', at: '2026-12-16T01:00:00Z', number: 51, to: ['jissou'] }, // 自分あては数えない
  ]
  const u = unansweredOf(ev, AGENTS)
  assert.deepEqual(u.map((q) => [q.number, q.waiting]), [[45, 'youken'], [50, 'chousei']])
})

const TEN = ['chousei', 'hantai', 'jissou', 'kaizen', 'kiroku', 'riyousha', 'seika', 'shugo', 'test', 'youken']
const jp = { title: '【jissou】テスト', user: { login: 'acct' } }
const yes = (...ns) => ns.map((n) => c('2026-12-16T02:00:00Z', `【${n}】賛成`))
const T1 = ['2026-12-16T01:00:00Z']
const tests = [{ filename: 'tests/a.js', status: 'modified', patch: '+x' }]

test('テストだけのPRは3体で見る。ほかの者の反対でも止まり、「全員で見る」で広がる', () => {
  const r = consentOf(jp, yes('test', 'hantai', 'youken'), T1, TEN, tests)
  assert.deepEqual([r.others, r.state], [['test', 'hantai', 'youken'], 'マージできる'])
  assert.equal(consentOf(jp, [...yes('test', 'hantai', 'youken'), c('2026-12-16T02:00:00Z', '【kaizen】反対')], T1, TEN, tests).state, '反対あり')
  assert.equal(consentOf(jp, [...yes('test', 'hantai', 'youken'), c('2026-12-16T02:00:00Z', '【test】全員で見る')], T1, TEN, tests).others.length, 9)
  assert.equal(consentOf(jp, [], T1, TEN, [{ filename: 'app/a.js', patch: '+x' }]).others.length, 9)
  assert.equal(consentOf(jp, [], T1, TEN).others.length, 9)
})

test('見分け方は reviewers.py と同じ', () => {
  const req = (patch, status = 'modified') => [{ filename: 'docs/requirements/1-a.md', status, patch }]
  assert.equal(isLight(req('+## 記録\n+- 反復 1')), true)
  for (const p of ['+- A1 新しい', '+- B3 ルール', '+  確かめ方：比べる', '-## 受け入れ条件']) assert.equal(isLight(req(p)), false)
  assert.equal(isLight(req('+x', 'added')), false)
  assert.equal(isLight([{ filename: 'docs/design/1.md', patch: '+x' }]), false)
})

test('もとのPRが入るまで待つ', () => {
  assert.deepEqual(basesOf('もとのPR：#33、#40\nCloses #5'), [33, 40])
  const p = { ...jp, body: 'もとのPR：#33' }
  assert.equal(consentOf(p, yes('test', 'hantai', 'youken'), T1, TEN, tests, () => false).state, '#33 待ち')
  assert.equal(consentOf(p, yes('test', 'hantai', 'youken'), T1, TEN, tests, () => true).state, 'マージできる')
})
