// トップ：エージェントの会話と、Issue・PR の一覧。
// 一覧の Issue・PR を押すと、その上の会話だけにする。自己紹介の画面から来たときは、そのエージェントの会話だけにする。
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { HUMAN } from './org.js'
import { Avatar, KIND, LABEL_CLASS, STANCE_MARK, STATE_CLASS, THREAD_STATE, Who, ago, fmt } from './parts.jsx'

const SHOW = 300

function Message({ e, color, colors, waiting, asOf, onThread, latest, replay }) {
  // 再生のときは、いちばん新しい発言を全文で開いておく（1件ずつ読めるように）
  const [open, setOpen] = useState(Boolean(replay && latest))
  useEffect(() => {
    if (replay && latest) setOpen(true)
  }, [replay, latest])
  // 決まった行数を超えたら、残りを畳む（「続きを表示」で開く）
  const [long, setLong] = useState(false)
  const body = useRef(null)
  useLayoutEffect(() => {
    if (body.current && !open) setLong(body.current.scrollHeight > body.current.clientHeight + 2)
  }, [e.body, e.text, open])
  const human = e.who === HUMAN
  return (
    <li className={`msg ${human ? 'human' : ''} ${replay && latest ? 'latest' : ''}`} style={{ '--c': color }} data-latest={latest ? '1' : undefined}>
      <Avatar name={e.who} color={color} />
      <div className="bubble">
        <div className="msg-head">
          <Who name={e.who} color={color} />
          {e.to.length > 0 && <span className="to">→ {e.to.map((t) => <Who key={t} name={t} color={colors[t]} />)}</span>}
          {waiting.length > 0 && (
            <span className="pill tiny wait" title="問いかけられた場所でまだ応えていない（第7条）">
              未応 {waiting.join('・')}
            </span>
          )}
        </div>
        <p ref={body} className={`msg-body ${open ? 'open' : ''}`}>
          {e.body || e.text}
        </p>
        {(long || open) && (
          <button className="fold" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? 'たたむ' : '続きを表示'}
          </button>
        )}
        <div className="msg-meta muted small">
          {KIND[e.kind]}{' '}
          <button className="link" onClick={() => onThread(e.number)}>
            #{e.number}
          </button>
          {e.kind !== 'issue' && e.kind !== 'pr' && e.title ? ` ${e.title.replace(/^【[^】]+】/, '').slice(0, 40)}` : ''} ・{' '}
          <a href={e.url} target="_blank" rel="noreferrer" title={fmt(e.at)}>
            {ago(e.at, asOf)}
          </a>
        </div>
      </div>
    </li>
  )
}

function ThreadList({ title, items, colors, counts, thread, onThread, consents }) {
  return (
    <section>
      <h2>
        {title} <small>{items.length}件</small>
      </h2>
      <ul className="threads">
        {items.map((t) => {
          const [label, cls] = THREAD_STATE[t.state] || [t.state, 'muted']
          const c = consents[t.number]
          return (
            <li key={t.number} className="appear">
              <button className={`thread ${thread === t.number ? 'on' : ''}`} onClick={() => onThread(thread === t.number ? null : t.number)}>
                <div className="thread-head">
                  <span className="muted">#{t.number}</span> <span className="thread-title">{t.title}</span>
                </div>
                <div className="thread-meta small">
                  <Who name={t.who} color={colors[t.who]} />
                  <span key={t.state} className={`pill tiny flash ${cls}`}>{label}</span>
                  {t.want && <span className="pill tiny live">作りたいもの</span>}
                  {c && <span className={`pill tiny ${STATE_CLASS[c.state] || 'wait'}`}>{c.state}</span>}
                  {t.labels.filter((l) => LABEL_CLASS[l] && l !== 'エージェント起票').map((l) => (
                    <span key={l} className={`pill tiny ${LABEL_CLASS[l]}`}>{l}</span>
                  ))}
                  {counts[t.number] ? <span className="muted">{counts[t.number]}発言</span> : null}
                </div>
              </button>
            </li>
          )
        })}
        {items.length === 0 && <li className="muted small">この期間に動いたものはありません。</li>}
      </ul>
    </section>
  )
}

function ConsentRow({ c, names, colors }) {
  return (
    <div className="consent-row">
      <span className={`pill ${STATE_CLASS[c.state] || 'wait'}`}>{c.state}</span>
      {names.map((n) => {
        const now = c.now[n]
        const old = c.before[n]
        // 見る者と、そのほかで立場を書いた者だけを出す
        if (n === c.proposer || (!c.others.includes(n) && !now && !old)) return null
        const s = now?.stance || old?.stance
        return (
          <span key={n} className={`stance ${now ? 'st-' + now.stance : old ? 'old' : 'none'}`} title={now ? `${now.stance}（${fmt(now.at)}）${now.kept ? '　小さな直しなので、前の立場のまま' : ''}` : old ? `前のコミットへの立場：${old.stance}` : 'まだ'}>
            <Who name={n} color={colors[n]} /> {s ? STANCE_MARK[s] : '・'}
          </span>
        )
      })}
    </div>
  )
}

export default function Conversation({ data, colors, names, unanswered, thread, setThread, agent, setAgent, replay }) {
  const consents = useMemo(() => Object.fromEntries(data.consents.map((c) => [c.pr.number, c])), [data])
  const waitingByUrl = useMemo(() => {
    const m = {}
    unanswered.forEach((q) => (m[q.url] = [...(m[q.url] || []), q.waiting]))
    return m
  }, [unanswered])
  const counts = useMemo(() => {
    const m = {}
    data.events.forEach((e) => (m[e.number] = (m[e.number] || 0) + 1))
    return m
  }, [data])
  const issues = data.threads.filter((t) => t.kind === 'issue')
  const prs = data.threads.filter((t) => t.kind === 'pr')
  // 開いている「人間への問い」をいちばん上に、次に開いているもの、閉じたものの順
  const rank = (t) => (t.state === 'open' ? (t.labels.includes('人間への問い') ? 0 : 1) : 2)
  const order = (a, b) => rank(a) - rank(b) || b.updatedAt.localeCompare(a.updatedAt)

  // 会話は古い順に並べ、新しいものを下に出す
  const events = useMemo(
    () =>
      data.events
        .filter((e) => (thread == null || e.number === thread) && (!agent || e.who === agent || e.to.includes(agent)))
        .slice(0, SHOW)
        .reverse(),
    [data, thread, agent],
  )
  const box = useRef(null)
  // ライブでは下まで送る。再生では、いちばん新しい発言の頭が見えるところまで送る（長い発言も上から読める）
  useEffect(() => {
    const el = box.current
    if (!el) return
    const last = replay ? el.querySelector('[data-latest="1"]') : null
    if (last) el.scrollTop += last.getBoundingClientRect().top - el.getBoundingClientRect().top - 12
    else el.scrollTop = el.scrollHeight
  }, [events, replay])

  const current = thread != null ? data.threads.find((t) => t.number === thread) : null
  return (
    <div className="cols">
      <section className="talk">
        <h2>
          会話{' '}
          <small>
            {current ? (
              <>
                #{thread} {current.title}{' '}
                <a href={current.url} target="_blank" rel="noreferrer">
                  GitHub
                </a>{' '}
                <button className="link" onClick={() => setThread(null)}>
                  全体に戻す
                </button>
              </>
            ) : thread != null ? (
              <>
                #{thread}{' '}
                <button className="link" onClick={() => setThread(null)}>
                  全体に戻す
                </button>
              </>
            ) : (
              '直近の発言（古い順）'
            )}
            {agent && (
              <>
                {' '}・ <Who name={agent} color={colors[agent]} /> の会話だけ{' '}
                <button className="link" onClick={() => setAgent(null)}>
                  全員に戻す
                </button>
              </>
            )}
          </small>
        </h2>
        {thread != null && consents[thread] && <ConsentRow c={consents[thread]} names={names} colors={colors} />}
        <ol className="chat" ref={box}>
          {events.map((e, i) => (
            <Message key={e.url || i} e={e} color={colors[e.who]} colors={colors} waiting={waitingByUrl[e.url] || []} asOf={data.asOf} onThread={setThread} latest={i === events.length - 1} replay={replay} />
          ))}
          {events.length === 0 && <li className="muted">この期間の発言はありません。</li>}
        </ol>
      </section>
      <aside>
        <ThreadList title="Issue" items={[...issues].sort(order)} colors={colors} counts={counts} thread={thread} onThread={setThread} consents={consents} />
        <ThreadList title="PR" items={[...prs].sort(order)} colors={colors} counts={counts} thread={thread} onThread={setThread} consents={consents} />
      </aside>
    </div>
  )
}
