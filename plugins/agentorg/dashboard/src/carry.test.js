import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { carryOf } from './carry.js'
import { consentOf } from './org.js'

// 一式の test_todo.py と同じ例。数え方がずれたら、どちらかで落ちる
const EX = JSON.parse(readFileSync(new URL('../../skills/agentorg/assets/kit/dot-github/scripts/examples_consent.json', import.meta.url), 'utf8'))
const pr = { title: EX.title, user: { login: 'acct' }, body: '' }
const setup = (c) => {
  const by = Object.fromEntries(c.commits.map((x) => [x.sha, x]))
  const asked = []
  const get = async (path) => {
    asked.push(path)
    const sha = path.split('?')[0].split('...').pop().split('/').pop()
    if (path.startsWith('/commits/')) return { sha, parents: by[sha].parents.map((p) => ({ sha: p })), files: by[sha].files }
    if (path.startsWith('/compare/')) return { files: [{ filename: 'app/a.js' }] }
    return { tree: [{ path: 'app/a.js', mode: '100644', sha: by[sha].blob }] }
  }
  const said = c.said.map(([at, body]) => ({ at, body, login: 'acct' }))
  const commits = c.commits.map((x) => ({ sha: x.sha, commit: { committer: { date: x.at } } }))
  return { get, asked, said, commits }
}

for (const c of EX.cases) {
  test(`例：${c.name}`, async () => {
    const { get, said, commits } = setup(c)
    const carry = await carryOf(get, pr, said, commits, EX.agents)
    const r = consentOf(pr, said, commits.map((x) => ({ at: x.commit.committer.date, ...carry[x.sha] })), EX.agents, c.files)
    assert.deepEqual([...r.others].sort(), c.need)
    assert.deepEqual(Object.keys(r.now).filter((n) => r.now[n].kept).sort(), c.kept)
    assert.equal(r.state, c.state)
  })
}

test('前の立場がなければ、GitHub を余分に読まない', async () => {
  const { get, asked, commits } = setup(EX.cases[1])
  assert.deepEqual(await carryOf(get, pr, [], commits, EX.agents), {})
  assert.deepEqual(await carryOf(get, pr, [{ at: '2026-12-18T09:00:00Z', body: '【test】賛成', login: 'acct' }], commits, EX.agents), {})
  assert.deepEqual(asked, [])
})

test('読めなければ、前の立場は数えない', async () => {
  const { said, commits } = setup(EX.cases[1])
  const carry = await carryOf(async () => null, pr, said, commits, EX.agents)
  const r = consentOf(pr, said, commits.map((x) => ({ at: x.commit.committer.date, ...carry[x.sha] })), EX.agents)
  assert.equal(r.state, '検討待ち')
})
