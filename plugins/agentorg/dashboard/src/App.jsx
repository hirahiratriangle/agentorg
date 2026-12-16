// エージェント部隊の可視化ツールの画面。
// トップ（#/）は会話と Issue・PR、自己紹介（#/agents）は各エージェントのカードと部隊の動き。
// 画面の切り替えは # のあとで行う（サイトでも手元でも、置き場所の URL を変えずに済むため）。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Agents from './Agents.jsx'
import Conversation from './Conversation.jsx'
import { build } from './build.js'
import { REPO, listSnapshotDays, listSnapshots, load, snapshotRaw } from './github.js'
import { HUMAN, activityByAgent, unansweredOf } from './org.js'
import { PALETTE, fmt } from './parts.jsx'

const REFRESH_SEC = 60
// 再生の速さ：1 こまを何ミリ秒見せるか
const PLAY_MS = 1000

const pageOf = () => (location.hash.startsWith('#/agents') ? 'agents' : 'talk')

export default function App() {
  const [page, setPage] = useState(pageOf)
  const [thread, setThread] = useState(null)
  const [agent, setAgent] = useState(null)
  useEffect(() => {
    const on = () => setPage(pageOf())
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])

  const [days, setDays] = useState(3)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [focus, setFocus] = useState(null)

  // 再生：recDays は録画のある日、recDay は選んだ日、recs はその日のこま、at はいま見ているこまの番号。null ならライブ
  const [recDays, setRecDays] = useState([])
  const [recDay, setRecDay] = useState(null)
  const [recs, setRecs] = useState(null)
  const [at, setAt] = useState(null)
  const [playing, setPlaying] = useState(false)
  const raws = useRef(new Map())
  const replay = at !== null

  const refresh = useCallback(async () => {
    setBusy(true)
    try {
      setData(await load(days))
      setError(null)
    } catch (e) {
      setError(String(e.message || e))
    } finally {
      setBusy(false)
    }
  }, [days])

  useEffect(() => {
    if (replay) return undefined
    refresh()
    const t = setInterval(refresh, REFRESH_SEC * 1000)
    return () => clearInterval(t)
  }, [refresh, replay])

  // 再生：こまを読み（一度読んだものは使い回す）、その時刻の様子に組み立てる
  useEffect(() => {
    if (!replay || !recs?.[at]) return undefined
    let live = true
    const rec = recs[at]
    ;(async () => {
      try {
        if (!raws.current.has(rec.path)) raws.current.set(rec.path, await snapshotRaw(rec.path))
        if (live) {
          setData(build(raws.current.get(rec.path), { days, asOf: rec.at }))
          setError(null)
        }
      } catch (e) {
        if (live) setError(String(e.message || e))
      }
    })()
    return () => {
      live = false
    }
  }, [replay, recs, at, days])

  useEffect(() => {
    if (!playing || !recs) return undefined
    const t = setInterval(() => {
      setAt((i) => {
        if (i >= recs.length - 1) {
          setPlaying(false)
          return i
        }
        return i + 1
      })
    }, PLAY_MS)
    return () => clearInterval(t)
  }, [playing, recs])

  const openDay = async (day) => {
    try {
      const rows = await listSnapshots(day)
      setPlaying(false)
      setRecDay(day)
      setRecs(rows)
      setAt(rows.length ? 0 : null)
      if (!rows.length) setError(`${day} の録画を読めません`)
    } catch (e) {
      setError(String(e.message || e))
    }
  }
  const startReplay = async () => {
    try {
      const ds = await listSnapshotDays()
      if (!ds.length) {
        setError('録画はまだありません')
        return
      }
      setRecDays(ds)
      await openDay(ds[0])
    } catch (e) {
      setError(String(e.message || e))
    }
  }
  const backToLive = () => {
    setPlaying(false)
    setAt(null)
  }

  const colors = useMemo(() => {
    const c = { [HUMAN]: 'var(--muted)' }
    data?.agents.forEach((a, i) => (c[a.name] = PALETTE[i % PALETTE.length]))
    return c
  }, [data])
  const names = data?.agents.map((a) => a.name) || []
  const activity = useMemo(() => (data ? activityByAgent(data.events, names) : {}), [data]) // eslint-disable-line
  const unanswered = useMemo(() => (data ? unansweredOf(data.events, names) : []), [data]) // eslint-disable-line
  const guardBy = useMemo(() => {
    const g = {}
    data?.guard.forEach((r) => (g[r.agent] = (g[r.agent] || 0) + 1))
    return g
  }, [data])

  if (!data) {
    return <main className="loading">{error ? <p className="error">読めませんでした：{error}</p> : <p>{REPO ? `${REPO} を読んでいます…` : '読んでいます…'}</p>}</main>
  }
  const running = data.runs.filter((r) => r.status !== 'completed')
  const talkWith = (name) => {
    setAgent(name)
    setThread(null)
    location.hash = '#/'
  }

  return (
    <main>
      <header>
        <div>
          <h1>エージェント部隊</h1>
          <p className="sub">
            <a href={`https://github.com/${REPO}`} target="_blank" rel="noreferrer">
              {REPO}
            </a>
            {data.kit && (
              <>
                {' '}・ {data.kit.title} ・ 一式 agentorg {data.kit.version}
              </>
            )}
            {data.constitution && <> ・ 憲法 v{data.constitution}</>}
          </p>
        </div>
        <nav className="tabs">
          <a href="#/" className={page === 'talk' ? 'on' : ''}>
            会話
          </a>
          <a href="#/agents" className={page === 'agents' ? 'on' : ''}>
            自己紹介
          </a>
        </nav>
        <div className="controls">
          <span className={`pill ${data.enabled === 'true' ? 'ok' : data.enabled === 'false' ? 'muted' : 'wait'}`} title="Variables の AGENTS_ENABLED（止めるスイッチ）">
            起こす仕組み：{data.enabled === 'true' ? 'オン' : data.enabled === 'false' ? 'オフ' : '読めない'}
          </span>
          {running.length > 0 && <span className="pill live">起動中 {running.length}</span>}
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="期間">
            <option value={1}>1日</option>
            <option value={3}>3日</option>
            <option value={7}>7日</option>
            <option value={14}>14日</option>
          </select>
          {replay ? (
            <>
              <select value={recDay} onChange={(e) => openDay(e.target.value)} aria-label="録画の日">
                {recDays.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <button onClick={() => setPlaying(!playing)}>{playing ? '止める' : '再生'}</button>
              <input
                type="range"
                className="seek"
                min={0}
                max={recs.length - 1}
                value={at}
                onChange={(e) => {
                  setPlaying(false)
                  setAt(Number(e.target.value))
                }}
                aria-label="録画の時刻"
              />
              <span className="muted small">
                {fmt(recs[at].at)}（{at + 1}/{recs.length}）
              </span>
              <button onClick={backToLive}>ライブ</button>
            </>
          ) : (
            <>
              <button onClick={refresh} disabled={busy}>
                {busy ? '読んでいます…' : '読み直す'}
              </button>
              <span className="muted small">{fmt(data.loadedAt)} に読んだ（{REFRESH_SEC}秒ごと）</span>
              <button onClick={startReplay}>録画</button>
            </>
          )}
        </div>
      </header>
      {error && <p className="error">{error}</p>}
      {page === 'agents' ? (
        <Agents data={data} colors={colors} names={names} activity={activity} unanswered={unanswered} guardBy={guardBy} days={days} onTalk={talkWith} />
      ) : (
        <Conversation data={data} colors={colors} names={names} unanswered={unanswered} thread={thread} setThread={setThread} agent={agent} setAgent={setAgent} />
      )}
    </main>
  )
}
