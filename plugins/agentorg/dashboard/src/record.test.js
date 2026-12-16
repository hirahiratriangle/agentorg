import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { RAW_VERSION } from './build.js'
import { fetchRaw } from './raw.js'
import { makeGet, save } from './record.js'
import { jstDay, parseSnapshotName, snapshotPath } from './snapshot.js'

const raw = (at, enabled = 'true') => ({ version: RAW_VERSION, fetchedAt: at, since: 'x', enabled: { value: enabled } })

test('こまの名前は日本時間の日付のフォルダに、UTC の時刻と要約の頭で', () => {
  assert.equal(jstDay('2026-12-20T16:00:00.000Z'), '2026-12-21')
  const p = snapshotPath('2026-12-20T16:00:00.123Z', 'abcdef0123456789')
  assert.equal(p, 'snapshots/2026-12-21/2026-12-20T16-00-00Z-abcdef012345.json.gz')
  assert.deepEqual(parseSnapshotName(p.split('/').pop()), { at: '2026-12-20T16:00:00Z', digest: 'abcdef012345' })
  assert.deepEqual(parseSnapshotName('README.md'), { at: null })
})

test('同じ姿は残さず、変わったら残す', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rec-'))
  const first = save(dir, raw('2026-12-20T03:00:00.000Z'))
  assert.equal(first.status, 'recorded')
  assert.equal(save(dir, raw('2026-12-20T03:10:00.000Z')).status, 'same')
  const third = save(dir, raw('2026-12-20T03:20:00.000Z', 'false'))
  assert.equal(third.status, 'recorded')
  const names = readdirSync(join(dir, 'snapshots', '2026-12-20'))
  assert.equal(names.length, 2)
  const back = JSON.parse(gunzipSync(readFileSync(join(dir, third.path))).toString())
  assert.equal(back.enabled.value, 'false')
})

test('records ブランチのものは作業場所から読み、ほかは GitHub から読む', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rec-'))
  mkdirSync(join(dir, 'wakes'))
  writeFileSync(join(dir, 'wakes', '2026-12-20.jsonl'), '{"run_id":1}\n')
  const asked = []
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, opts) => {
    asked.push([url, opts.headers.Authorization])
    const path = url.replace('https://api.github.com/repos/o/r', '')
    const body = path.startsWith('/contents/CONSTITUTION.md') ? '# 憲法 v1.0' : path.startsWith('/contents/') || path.startsWith('/actions') ? null : []
    return body === null ? new Response('no', { status: 404 }) : new Response(typeof body === 'string' ? body : JSON.stringify(body))
  }
  try {
    const r = await fetchRaw(makeGet('o/r', 'tok', dir), 14, new Date('2026-12-20T03:00:00Z'))
    assert.deepEqual(r.wakes, ['{"run_id":1}\n'])
    assert.deepEqual(r.guard, [])
    assert.equal(r.constitution, '# 憲法 v1.0')
    assert.equal(r.fetchedAt, '2026-12-20T03:00:00.000Z')
    assert.ok(asked.every(([u, a]) => u.startsWith('https://api.github.com/repos/o/r/') && a === 'Bearer tok'))
    assert.ok(!asked.some(([u]) => u.includes('ref=records')))
  } finally {
    globalThis.fetch = realFetch
  }
})
