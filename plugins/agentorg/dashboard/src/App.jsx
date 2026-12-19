// エージェント部隊の可視化ツールの画面。
// トップ（#/）は会話と Issue・PR、自己紹介（#/agents）は各エージェントのカードと部隊の動き、活動（#/activity）は使ったモデルと量。
// 画面の切り替えは # のあとで行う（サイトでも手元でも、置き場所の URL を変えずに済むため）。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Activity from './Activity.jsx'
import Agents from './Agents.jsx'
import Conversation from './Conversation.jsx'
import { build } from './build.js'
import { REPO, listSnapshotDays, listSnapshots, load, loadRaw, snapshotRaw } from './github.js'
import { momentsOf, rawAt } from './timeline.js'
import { HUMAN, activityByAgent, unansweredOf } from './org.js'
import { PALETTE, fmt } from './parts.jsx'

const REFRESH_SEC = 60
// 再生の速さ：1 つの出来事を見せるミリ秒。画面の動き（会話・Issue・PR の移り変わり）が分かればよく、
// 文章を読み切れる速さにはしない（2026-12-19 依頼者。読みたいときは止めて、こまを送る）
const SPEEDS = { ゆっくり: 1000, ふつう: 400, はやい: 150 }
// 再生で組み立てる期間（日）。録画が読む最長と同じ
const MOVIE_DAYS = 14


const pageOf = () => (location.hash.startsWith('#/agents') ? 'agents' : location.hash.startsWith('#/activity') ? 'activity' : 'talk')

// film を渡すと「フィルム」（動画を作るとき。.github/scripts/movie.mjs が使う）になる：
// 録画の再生の姿を、外から渡された番号のこまで描き、描き終えたら window.__filmReady に { at, stay }（見せるミリ秒。再生の「ふつう」）を置く。
// GitHub は読まない（film.raw だけを使う）
export default function App({ film = null }) {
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

  // 再生（動画のように）：録画のこま（なければ今の姿）を元に、出来事の時刻ごとにその時の姿を組み立て直して流す。
  // movie は { raw, moments }、at はいま見ている出来事の番号。null ならライブ
  const [recDays, setRecDays] = useState([])
  const [recDay, setRecDay] = useState(null)
  const [movie, setMovie] = useState(film)
  const [at, setAt] = useState(film ? 0 : null)
  const [builtAt, setBuiltAt] = useState(null)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState('ふつう')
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

  // 再生：いまの出来事の時刻の姿に組み立てる
  useEffect(() => {
    if (!replay || !movie?.moments.length) return
    const t = movie.moments[at]
    setData(build(rawAt(movie.raw, t), { days: MOVIE_DAYS, asOf: new Date(t).toISOString() }))
    setBuiltAt(at)
  }, [replay, movie, at])

  // フィルム：描き終えたら、そのこまを見せる時間（ふつうの速さで読める長さ）を知らせる
  useEffect(() => {
    if (!film || builtAt !== at || !data) return undefined
    const stay = SPEEDS.ふつう
    window.__filmGo = (i) => {
      if (i === at) return // 同じこまなら描き直さない（いまの知らせのまま）
      window.__filmReady = null
      setAt(i)
    }
    let f2
    const f1 = requestAnimationFrame(() => (f2 = requestAnimationFrame(() => (window.__filmReady = { at, stay }))))
    return () => {
      cancelAnimationFrame(f1)
      cancelAnimationFrame(f2)
    }
  }, [film, builtAt, at, data, movie])

  // 次の出来事へ（速さごとに決まった間で）
  useEffect(() => {
    if (!playing || !movie || !data) return undefined
    const t = setTimeout(() => {
      if (at >= movie.moments.length - 1) setPlaying(false)
      else setAt(at + 1)
    }, SPEEDS[speed])
    return () => clearTimeout(t)
  }, [playing, movie, speed, at, data])

  const play = (raw) => {
    const moments = momentsOf(raw)
    if (!moments.length) {
      setError('再生する出来事がありません')
      return
    }
    setMovie({ raw, moments })
    setAt(0)
    setPlaying(true)
  }
  // その日の最後のこまを元にする（その日までの出来事がすべて入っている）
  const openDay = async (day) => {
    try {
      const rows = await listSnapshots(day)
      if (!rows.length) {
        setError(`${day} の録画を読めません`)
        return
      }
      setRecDay(day)
      play(await snapshotRaw(rows[rows.length - 1].path))
    } catch (e) {
      setError(String(e.message || e))
    }
  }
  // いままで：GitHub の今の姿から流す。録画はすべての活動が終わったときに 1 回だけ作るので、途中の様子はこちらで見る
  const openNow = async () => {
    try {
      setRecDay(null)
      play(await loadRaw(MOVIE_DAYS))
    } catch (e) {
      setError(String(e.message || e))
    }
  }
  const startReplay = async () => {
    try {
      setRecDays(await listSnapshotDays())
    } catch (e) {
      setError(String(e.message || e))
    }
    await openNow()
  }
  const backToLive = () => {
    setPlaying(false)
    setAt(null)
    setMovie(null)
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
          <a href="#/activity" className={page === 'activity' ? 'on' : ''}>
            活動
          </a>
        </nav>
        {film ? (
          <div className="controls">
            <span className="muted small clock">{fmt(new Date(movie.moments[at]).toISOString())}</span>
          </div>
        ) : (
        <div className="controls">
          <span className={`pill ${data.enabled === 'true' ? 'ok' : data.enabled === 'false' ? 'muted' : 'wait'}`} title="Variables の AGENTS_ENABLED（止めるスイッチ）">
            起こす仕組み：{data.enabled === 'true' ? 'オン' : data.enabled === 'false' ? 'オフ' : '読めない'}
          </span>
          {running.length > 0 && <span className="pill live">起動中 {running.length}</span>}
          {/* 活動は制作ごとに見るので、期間を選ばない */}
          {page !== 'activity' && (
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="期間">
            <option value={1}>1日</option>
            <option value={3}>3日</option>
            <option value={7}>7日</option>
            <option value={14}>14日</option>
          </select>
          )}
          {replay ? (
            <>
              {recDays.length > 0 && (
                <select value={recDay ?? ''} onChange={(e) => (e.target.value ? openDay(e.target.value) : openNow())} aria-label="録画の日">
                  <option value="">いままで</option>
                  {recDays.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              )}
              <button onClick={() => (at >= movie.moments.length - 1 ? (setAt(0), setPlaying(true)) : setPlaying(!playing))}>
                {playing ? '止める' : at >= movie.moments.length - 1 ? '始めから' : '再生'}
              </button>
              <select value={speed} onChange={(e) => setSpeed(e.target.value)} aria-label="速さ">
                {Object.keys(SPEEDS).map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <input
                type="range"
                className="seek"
                min={0}
                max={movie.moments.length - 1}
                value={at}
                onChange={(e) => {
                  setPlaying(false)
                  setAt(Number(e.target.value))
                }}
                aria-label="再生の時刻"
              />
              <span className="muted small clock">
                {fmt(new Date(movie.moments[at]).toISOString())}（{at + 1}/{movie.moments.length}）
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
        )}
      </header>
      {error && <p className="error">{error}</p>}
      {page === 'agents' ? (
        <Agents data={data} colors={colors} names={names} activity={activity} unanswered={unanswered} guardBy={guardBy} days={days} onTalk={talkWith} />
      ) : page === 'activity' ? (
        <Activity data={data} colors={colors} names={names} />
      ) : (
        <Conversation data={data} colors={colors} names={names} unanswered={unanswered} thread={thread} setThread={setThread} agent={agent} setAgent={setAgent} replay={replay} />
      )}
    </main>
  )
}
