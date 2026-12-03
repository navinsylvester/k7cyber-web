'use client'

import type AccountsSDK from '@livechat/accounts-sdk'
import type { ICustomerProfile, IDetailsWidget } from '@livechat/agent-app-sdk'
import React, { useCallback, useEffect, useRef, useState } from 'react'

import type { SidebarView } from '@/lib/support/livechat-sidebar'

/* The agent sidebar in LiveChat (SupportParts S40; 14-live-chat.md §4, 09-portal-guide.md §4h). LiveChat's agent app frames this
   page beside the chat and tells it which customer is open (`customer_profile`) and which theme it is in. The agent signs in with
   LiveChat once (silently when LiveChat's own session allows, else one click); the server checks the token and gives the frame a pass,
   kept in this frame's session storage. The chat is never written while it runs: putting it on a case is recorded, and the
   transcript goes on when the chat ends. */

type Pass = { pass: string; exp: number; name: string; email: string }
type Phase = 'connecting' | 'outside' | 'signin' | 'signing' | 'ready'

const PASS_KEY = 'k7-lc-pass'
const API = '/api/support/livechat/sidebar'

const readPass = (): Pass | null => {
  try {
    const p = JSON.parse(sessionStorage.getItem(PASS_KEY) ?? 'null') as Pass | null
    return p && p.exp * 1000 > Date.now() + 60_000 ? p : null
  } catch {
    return null
  }
}

const setTheme = (t: string | null | undefined) => {
  if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t)
}

const when = (iso: string | null | undefined): string => {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

class AuthGone extends Error {}

type AccountsData = { type?: string; access_token?: string; state?: string; [k: string]: unknown }

/** What LiveChat's sign-in window posts back (the accounts SDK's own listener, written out): `{ data }` or `{ error }` from LiveChat's
    accounts origin. Rejects when the window closes without an answer. */
const accountsReply = (win: Window): Promise<AccountsData> =>
  new Promise((resolve, reject) => {
    const origins = ['https://accounts.livechat.com', 'https://accounts.livechatinc.com']
    let closedAt = 0
    const stop = () => {
      window.removeEventListener('message', onMessage)
      window.clearInterval(poll)
    }
    const onMessage = (e: MessageEvent) => {
      if (!origins.includes(e.origin)) return
      const m = e.data as { data?: AccountsData; error?: { description?: string } } | null
      if (!m || (!m.data && !m.error)) return
      stop()
      if (m.error) return reject(new Error(m.error.description || 'LiveChat refused the sign-in.'))
      const d = { ...m.data! }
      if (d.access_token) d.type = 'token'
      resolve(d)
    }
    // The window posts, then closes: give the message a moment before calling a closed window a cancel.
    const poll = window.setInterval(() => {
      if (!win.closed) return
      if (!closedAt) closedAt = Date.now()
      else if (Date.now() - closedAt > 1_000) {
        stop()
        reject(new Error('The sign-in window was closed before LiveChat answered.'))
      }
    }, 400)
    window.addEventListener('message', onMessage)
  })

export function LiveChatSidebar({ clientId, theme }: { clientId: string; theme: 'light' | 'dark' | null }) {
  const [phase, setPhase] = useState<Phase>('connecting')
  const [pass, setPass] = useState<Pass | null>(null)
  const [profile, setProfile] = useState<ICustomerProfile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const widget = useRef<IDetailsWidget | null>(null)
  const accountsSdk = useRef<AccountsSDK | null>(null)
  // The silent flow and the button can both answer; the first one in signs the frame in.
  const signingIn = useRef(false)

  /* ---------- LiveChat's frame ---------- */

  useEffect(() => {
    setTheme(theme)
    let alive = true
    const fallback = window.setTimeout(() => alive && setPhase((p) => (p === 'connecting' ? 'outside' : p)), 8_000)
    const onProfile = (p: ICustomerProfile) => setProfile(p)
    const onTheme = (d: { theme: string }) => setTheme(d.theme)
    import('@livechat/agent-app-sdk')
      .then(({ createDetailsWidget }) => createDetailsWidget())
      .then((w) => {
        if (!alive) return
        window.clearTimeout(fallback)
        widget.current = w
        setTheme(w.getTheme())
        w.on('change_theme', onTheme)
        w.on('customer_profile', onProfile)
        const first = w.getCustomerProfile()
        if (first) setProfile(first)
        const saved = readPass()
        setPass(saved)
        setPhase(saved ? 'ready' : 'signin')
      })
      .catch(() => alive && setPhase('outside'))
    return () => {
      alive = false
      window.clearTimeout(fallback)
      widget.current?.off('customer_profile', onProfile)
      widget.current?.off('change_theme', onTheme)
    }
  }, [theme])

  /* ---------- Sign in with LiveChat ---------- */

  const finishSignIn = useCallback(async (accessToken: string) => {
    if (signingIn.current) return
    signingIn.current = true
    try {
      const res = await fetch(`${API}/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accessToken }) })
      const data = (await res.json().catch(() => ({}))) as Partial<Pass> & { error?: string }
      if (!res.ok || !data.pass) throw new Error(data.error ?? 'LiveChat did not accept the sign-in.')
      const p = { pass: data.pass, exp: Number(data.exp), name: String(data.name ?? ''), email: String(data.email ?? '') }
      sessionStorage.setItem(PASS_KEY, JSON.stringify(p))
      setPass(p)
      setPhase('ready')
    } finally {
      signingIn.current = false
    }
  }, [])

  // Made once and kept, so the button can open LiveChat's window inside the click.
  const sdk = useCallback(async (): Promise<AccountsSDK> => {
    if (accountsSdk.current) return accountsSdk.current
    const { default: Sdk } = await import('@livechat/accounts-sdk')
    accountsSdk.current = new Sdk({ client_id: clientId, redirect_uri: `${window.location.origin}/support/livechat/sidebar`, response_type: 'token', transaction: { force_local_storage: true } })
    return accountsSdk.current
  }, [clientId])

  // Silent first: LiveChat's own session sometimes lets the hidden flow through. If it does not, the button asks for one click.
  useEffect(() => {
    if (phase !== 'signin' || !clientId) return
    let alive = true
    ;(async () => {
      try {
        const s = await sdk()
        const data = await Promise.race([s.iframe().authorize(), new Promise<never>((_, no) => window.setTimeout(() => no(new Error('timeout')), 8_000))])
        if (alive && data?.type === 'token' && s.verify(data)) await finishSignIn(data.access_token)
      } catch {
        // Stay on the button.
      }
    })()
    return () => {
      alive = false
    }
  }, [phase, clientId, sdk, finishSignIn])

  /* The button opens LiveChat's sign-in window itself, inside the click. The SDK's own popup first asks the browser for storage access
     and opens the window only when that settles, which inside a frame left the button waiting for ever (seen 2026-12-02). LiveChat's
     window posts the token back to this frame, as it does for the SDK. */
  const signIn = () => {
    setError(null)
    const s = accountsSdk.current
    if (!s) {
      setError('LiveChat’s sign-in is still loading. Try again in a moment.')
      void sdk()
      return
    }
    const url = s.authorizeURL({}, 'button')
    const w = 500
    const h = 650
    const win = window.open(url, 'livechat-login-popup', `popup,width=${w},height=${h},left=${Math.round(window.screen.width / 2 - w / 2)},top=${Math.round(window.screen.height / 2 - h / 2)}`)
    if (!win) {
      setError('The browser blocked LiveChat’s sign-in window. Allow pop-ups for this panel, then try again.')
      return
    }
    setPhase('signing')
    accountsReply(win)
      .then(async (data) => {
        if (data.type !== 'token' || !data.access_token || !s.verify(data as Parameters<AccountsSDK['verify']>[0])) throw new Error('The sign-in did not come back from LiveChat.')
        await finishSignIn(String(data.access_token))
      })
      .catch((e: Error) => {
        setError(e.message || 'The sign-in did not finish.')
        setPhase('signin')
      })
  }

  const signOut = useCallback(() => {
    sessionStorage.removeItem(PASS_KEY)
    setPass(null)
    setPhase('signin')
  }, [])

  /* ---------- What the agent sees ---------- */

  if (phase === 'connecting') return <Shell>{<p className="lcs-quiet">Connecting to LiveChat…</p>}</Shell>
  if (phase === 'outside')
    return (
      <Shell>
        <p className="lcs-quiet">This page is K7 Support’s panel for LiveChat. It works inside LiveChat’s agent app, beside a chat.</p>
      </Shell>
    )
  if (!clientId)
    return (
      <Shell>
        <p className="lcs-quiet">The LiveChat sidebar is not configured on this server.</p>
      </Shell>
    )
  if (phase !== 'ready' || !pass)
    return (
      <Shell>
        <div className="lcs-sign">
          <p className="lcs-quiet">Sign in with your LiveChat account to see the customer’s cases from Dynamics.</p>
          <button className="btn btn-primary btn-sm" type="button" onClick={signIn} disabled={phase === 'signing'} aria-busy={phase === 'signing'}>
            {phase === 'signing' ? 'Signing in…' : 'Sign in with LiveChat'}
          </button>
          {error && (
            <p className="lcs-err" role="alert">
              {error}
            </p>
          )}
        </div>
      </Shell>
    )

  const chatId = profile?.chat?.id ?? ''
  return (
    <Shell me={pass}>
      {chatId ? <ChatPanel key={chatId} chatId={chatId} pass={pass.pass} onAuthGone={signOut} widget={widget} /> : <p className="lcs-quiet">Open a chat to see who the customer is.</p>}
    </Shell>
  )
}

/** One chat's view. Keyed by the chat id, so switching chats starts it fresh. */
function ChatPanel({ chatId, pass, onAuthGone, widget }: { chatId: string; pass: string; onAuthGone: () => void; widget: React.RefObject<IDetailsWidget | null> }) {
  const [v, setView] = useState<SidebarView | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [ticket, setTicket] = useState('')
  const [title, setTitle] = useState('')

  const call = useCallback(
    async <T,>(path: string, body: Record<string, unknown>, method = 'POST'): Promise<T> => {
      const res = await fetch(`${API}/${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pass}` }, body: JSON.stringify(body) })
      const data = (await res.json().catch(() => ({}))) as T & { error?: string }
      if (res.status === 401) {
        onAuthGone()
        throw new AuthGone()
      }
      if (!res.ok) throw new Error(data.error ?? `The portal answered ${res.status}.`)
      return data
    },
    [pass, onAuthGone],
  )

  useEffect(() => {
    let alive = true
    call<SidebarView>('chat', { chatId })
      .then((data) => alive && setView(data))
      .catch((e: Error) => alive && !(e instanceof AuthGone) && setError(e.message))
    return () => {
      alive = false
    }
  }, [chatId, call])

  const act = async (key: string, fn: () => Promise<string>) => {
    setBusy(key)
    setError(null)
    setDone(null)
    try {
      const said = await fn()
      setDone(said || null)
      setView(await call<SidebarView>('chat', { chatId }))
    } catch (e) {
      if (!(e instanceof AuthGone)) setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const putOn = (t: string) =>
    act(`link:${t}`, async () => {
      const r = await call<{ ticket: string; now: boolean; visible: boolean | null }>('link', { chatId, ticket: t })
      setTicket('')
      // The note under the customer says where the chat goes now; no second message.
      if (!r.now) return ''
      return r.visible ? `The transcript is on ${r.ticket}, where the customer sees it too.` : `The transcript is on ${r.ticket} as an internal note: this chat is not that case’s customer’s.`
    })

  const unlink = () =>
    act('unlink', async () => {
      await call('link', { chatId }, 'DELETE')
      return 'Taken back. The chat goes where it would have gone.'
    })

  const newCase = () =>
    act('case', async () => {
      const r = await call<{ ticket: string; assignedTo: string | null }>('case', { chatId, title })
      setTitle('')
      return `${r.ticket} opened${r.assignedTo ? ` and assigned to ${r.assignedTo}` : ', unassigned'}.`
    })

  const sendLink = async (url: string, t: string) => {
    setError(null)
    try {
      await widget.current?.putMessage(`Your case ${t}: ${url}`)
      setDone(`The link to ${t} is in your reply box. Press send when it reads right.`)
    } catch {
      setError('LiveChat did not take the text. Copy the link instead.')
    }
  }

  const record = v?.record
  const ended = record?.state === 'attached' || record?.state === 'filed'
  const linked = record && ['open', 'pending', 'failed'].includes(record.state) ? record.linkedTicket : null
  const goesTo = linked ?? (ended || record?.state === 'dismissed' || record?.state === 'inbox' ? null : (v?.fromTicket ?? null))

  return (
    <>
      {!v && !error && <p className="lcs-quiet">Looking up the customer…</p>}
      {done && (
        <p className="lcs-done" role="status">
          {done}
        </p>
      )}
      {error && (
        <p className="lcs-err" role="alert">
          {error}
        </p>
      )}

      {v && !v.chat.support && <p className="lcs-quiet">This chat is in a team outside support, so K7 Support keeps and shows nothing for it.</p>}

      {v && v.chat.support && (
        <>
          <section className="lcs-who" aria-label="Customer">
            <p className={`lcs-match is-${v.match}`}>{v.match === 'verified' ? 'Verified portal customer' : v.match === 'email' ? 'Matched by the chat’s email' : 'No contact found'}</p>
            {v.contact ? (
              <>
                <h1 className="lcs-name">{v.contact.name || v.customer.name}</h1>
                <p className="lcs-ids">{[v.contact.email, v.contact.mobile].filter(Boolean).join(' · ')}</p>
                {v.contact.account && <p className="lcs-org">{v.contact.account}</p>}
                <p className="lcs-tags">
                  {v.contact.vertical && <span className="tag">{v.contact.vertical}</span>}
                  {v.contact.portal && <span className="tag tag-solid">Portal account</span>}
                  {v.care && (
                    <span className={`care is-${v.care.level}`} title={v.care.reason}>
                      <i aria-hidden="true" />
                      {v.care.level === 'high' ? 'Handle with care' : v.care.level === 'watch' ? 'Watch' : 'Happy customer'}
                    </span>
                  )}
                </p>
                {v.care?.reason && v.care.level !== 'good' && <p className="lcs-care">{v.care.reason}</p>}
                <a className="link-u lcs-open" href={v.contact.href} target="_blank" rel="noreferrer">
                  Open in the workspace ↗
                </a>
              </>
            ) : (
              <>
                <h1 className="lcs-name">{v.customer.name || 'Customer'}</h1>
                <p className="lcs-ids">{v.customer.email || 'No email in the chat yet.'}</p>
                <p className="lcs-quiet">{v.customer.email ? 'No Dynamics contact has this email. Create one in the workspace, then open the chat again.' : 'Ask for their email, or put the chat on a case by its number.'}</p>
              </>
            )}
          </section>

          {ended ? (
            <p className="lcs-route">Transcript on {record?.ticket}.</p>
          ) : record?.state === 'inbox' ? (
            <p className="lcs-route">Ended. Waiting in the workspace’s chat inbox: put it on a case below.</p>
          ) : record?.state === 'dismissed' ? (
            <p className="lcs-route is-quiet">Ended and set aside in the workspace.</p>
          ) : goesTo ? (
            <p className="lcs-route">
              {v.chat.active ? 'When this chat ends, its transcript goes on' : 'Its transcript goes on'} <b>{goesTo}</b>
              {linked ? ` (chosen by ${record?.linkedBy ?? 'an agent'}).` : ' (the case the customer opened the chat from).'}
              {linked && (
                <>
                  {' '}
                  <button className="link-u textbtn" type="button" onClick={unlink} disabled={busy !== null}>
                    {busy === 'unlink' ? 'Taking back…' : 'Take back'}
                  </button>
                </>
              )}
            </p>
          ) : (
            <p className="lcs-route is-quiet">{v.chat.active ? 'When this chat ends, it waits in the workspace’s chat inbox unless you put it on a case.' : 'Not on a case.'}</p>
          )}

          {v.contact && (
            <section aria-label="Cases">
              <h2 className="label lcs-h">
                Cases · {v.totalCases}
                {v.totalCases > v.cases.length ? ` (latest ${v.cases.length})` : ''}
              </h2>
              {v.cases.length ? (
                <ul className="lcs-cases">
                  {v.cases.map((c) => {
                    const mentioned = v.chat.mentioned.includes(c.ticket) || v.fromTicket === c.ticket
                    const chosen = (ended ? record?.ticket : goesTo) === c.ticket
                    return (
                      <li className={`lcs-case${chosen ? ' is-chosen' : ''}`} key={c.id}>
                        <div className="lcs-case-top">
                          <a className="lcs-tid" href={c.href} target="_blank" rel="noreferrer">
                            {c.ticket}
                          </a>
                          <span className={`tag${c.open ? '' : ' tag-closed'}`}>{c.status || (c.open ? 'Open' : 'Closed')}</span>
                        </div>
                        <p className="lcs-case-title">{c.title}</p>
                        <p className="lcs-case-meta">
                          Updated {when(c.updated)}
                          {mentioned ? ' · named in this chat' : ''}
                        </p>
                        <div className="lcs-case-acts">
                          {c.open && !chosen && !ended && record?.state !== 'dismissed' && (
                            <button className="link-u textbtn" type="button" onClick={() => putOn(c.ticket)} disabled={busy !== null}>
                              {busy === `link:${c.ticket}` ? 'Putting it on…' : 'Put this chat on it'}
                            </button>
                          )}
                          {v.chat.active && (
                            <button className="link-u textbtn" type="button" onClick={() => sendLink(c.customerUrl, c.ticket)} disabled={busy !== null}>
                              Send the link
                            </button>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="lcs-quiet">No cases yet.</p>
              )}
            </section>
          )}

          {!ended && record?.state !== 'dismissed' && (
            <>
              <form
                className="lcs-act"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (ticket.trim()) void putOn(ticket.trim().toUpperCase())
                }}
              >
                <div className="field">
                  <label className="label" htmlFor="lcs-ticket">
                    Another case
                  </label>
                  <span className="control">
                    <input id="lcs-ticket" className="mono" value={ticket} onChange={(e) => setTicket(e.target.value)} placeholder="CS-01211-N8N4" autoComplete="off" spellCheck={false} />
                  </span>
                </div>
                <button className="btn btn-line btn-sm" type="submit" disabled={busy !== null || !ticket.trim()}>
                  {busy === `link:${ticket.trim().toUpperCase()}` ? 'Putting it on…' : 'Put on this case'}
                </button>
              </form>

              {v.contact && (
                <form
                  className="lcs-act"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void newCase()
                  }}
                >
                  <div className="field">
                    <label className="label" htmlFor="lcs-title">
                      New case from this chat
                    </label>
                    <span className="control">
                      <input id="lcs-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What the customer needs" maxLength={200} autoComplete="off" />
                    </span>
                    <span className="hint">
                      For {v.contact.name}. {v.me.dynamicsUser ? `Assigned to ${v.me.dynamicsUser}.` : 'No Dynamics user has your email, so it stays unassigned.'}
                    </span>
                  </div>
                  <button className="btn btn-line btn-sm" type="submit" disabled={busy !== null || title.trim().length < 4}>
                    {busy === 'case' ? 'Opening…' : 'Open the case'}
                  </button>
                </form>
              )}
            </>
          )}
        </>
      )}
    </>
  )
}

function Shell({ me, children }: { me?: Pass | null; children: React.ReactNode }) {
  return (
    <main className="lcs">
      <header className="lcs-head">
        <span className="label">K7 Support</span>
        {me && <span className="lcs-me">{me.name || me.email}</span>}
      </header>
      {children}
    </main>
  )
}
