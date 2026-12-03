import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { SubmitButton } from '@/components/partner/SubmitButton.client'
import { Empty, Field, Flash, PageHead, When } from '@/components/support/Parts'
import { WS, WorkspaceBar } from '@/components/support/WorkspaceBar'
import { chatInbox, contactForChat, liveChatConfig, type ChatRow } from '@/lib/support/livechat'
import { requireAgent } from '@/lib/support/session'

import { attachChatAction, dismissChatAction, fileChatAction } from './actions'

export const metadata: Metadata = { title: 'Chats' }

type SP = { ok?: string; ticket?: string; error?: string; message?: string; row?: string }

const ERRORS: Record<string, string> = {
  ticket: 'Type a case number such as CS-01225-H8W2.',
  title: 'Give the new case a title.',
  contact: 'The chat has no contact yet: create the contact first, then file the case.',
  failed: 'That did not go through.',
}

const STATE_LABEL: Record<string, string> = { attached: 'On a case', filed: 'Case filed', dismissed: 'Set aside' }

/** The new case's title: the customer's first line, cut at a word. */
const firstLine = (r: ChatRow): string => {
  const line = (r.transcript ?? '').split('\n').find((l) => r.customerName && l.includes(`] ${r.customerName}: `)) ?? (r.transcript ?? '').split('\n')[0] ?? ''
  const text = line.replace(/^\[[0-9:]*\] [^:]+: /, '').trim()
  return text.length > 90 ? `${text.slice(0, 90).replace(/\s+\S*$/, '')}…` : text
}

/* The chat inbox (09-portal-guide.md §4h, SupportParts S39): support chats from LiveChat that did not name a case of a signed-in
   customer. Each one is put on a case, filed as a new case, or set aside; the answer is written to Dynamics as the agent. */
export default async function ChatsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const me = await requireAgent()
  const configured = Boolean(liveChatConfig())
  const inbox = configured ? await chatInbox() : { rows: [], total: 0, done: [], failed: 0 }
  const contacts = await Promise.all(inbox.rows.map((r) => contactForChat(me.auth, r)))
  const error = sp.error ? `${ERRORS[sp.error] ?? 'Try again.'}${sp.error === 'failed' && sp.message ? ` ${sp.message}` : ''}` : null

  return (
    <>
      <WorkspaceBar active="chats" />
      <section className="sheet ws g-paper">
        <PageHead
          above={
            <span className="label muted">
              {String(inbox.total).padStart(2, '0')} in the inbox{inbox.failed ? ` · ${String(inbox.failed).padStart(2, '0')} not read from LiveChat yet` : ''}
            </span>
          }
          title="Chats"
          lede="Support chats from LiveChat that named no case. A signed-in customer’s chat about one of their cases goes onto that case by itself; every other chat waits here until someone puts it on a case, files a new case from it, or sets it aside."
        />
        {sp.ok === 'attached' && <Flash>The transcript is on {sp.ticket ?? 'the case'}, where the customer sees it too.</Flash>}
        {sp.ok === 'attached-internal' && <Flash>The transcript is on {sp.ticket ?? 'the case'} as an internal note: the chat’s email is not that case’s customer, so the customer does not see it.</Flash>}
        {sp.ok === 'dismissed' && <Flash>Set aside. Nothing was written to Dynamics.</Flash>}
        {sp.ok === 'contact' && <Flash>Contact created. The chat finds it by its email now.</Flash>}
        {error && <Flash kind="error">{error}</Flash>}

        {!configured ? (
          <Empty label="Live chat is off">This environment has no LiveChat account set (LIVECHAT_LICENSE or LIVECHAT_ORGANIZATION_ID), so no chats arrive here.</Empty>
        ) : inbox.rows.length ? (
          <ol className="chat-rows">
            {inbox.rows.map((r, i) => {
              const who = contacts[i]
              const title = firstLine(r)
              return (
                <li className="chat-row" key={r.id} id={`chat-${r.id}`}>
                  <div className="chat-head">
                    <div>
                      <span className="label muted">
                        <When date={r.endedAt ?? r.startedAt} /> · {r.messages ?? 0} messages{r.agents ? ` · ${r.agents}` : ''}
                      </span>
                      <h2 className="chat-who">{r.customerName || r.customerEmail || 'Visitor'}</h2>
                      <p className="chat-ids">
                        {r.customerEmail && <span className="mono">{r.customerEmail}</span>}
                        {r.customerPhone && <span className="mono">{r.customerPhone}</span>}
                      </p>
                    </div>
                    <div className="tags">
                      <span className={`tag${r.verified ? ' tag-state' : ''}`}>{r.verified ? 'Portal customer' : 'Not verified'}</span>
                      {r.tags && <span className="tag">{r.tags}</span>}
                    </div>
                  </div>
                  <p className="chat-contact">
                    {who ? (
                      <>
                        Contact: <Link className="link-u" href={`${WS}/customers/contacts/${who.contactId}`}>{who.name || who.email}</Link>
                        {r.verified ? ' (signed in on the portal)' : ' (matched by email)'}
                      </>
                    ) : (
                      <>
                        No contact has this email.{' '}
                        <Link className="link-u" href={`${WS}/customers/contacts/new?${new URLSearchParams({ email: r.customerEmail ?? '', firstName: (r.customerName ?? '').split(' ')[0] ?? '', lastName: (r.customerName ?? '').split(' ').slice(1).join(' '), mobile: r.customerPhone ?? '', return: 'chats' }).toString()}`}>
                          Create the contact
                        </Link>
                      </>
                    )}
                  </p>
                  <details className="chat-read">
                    <summary className="label">Read the chat</summary>
                    {r.prechat && r.prechat.length > 0 && (
                      <dl className="chat-form">
                        {r.prechat.map((f) => (
                          <React.Fragment key={f.label}>
                            <dt className="label">{f.label}</dt>
                            <dd>{f.answer}</dd>
                          </React.Fragment>
                        ))}
                      </dl>
                    )}
                    <pre className="chat-text">{r.transcript || '(no messages)'}</pre>
                    {r.agentNotes && (
                      <>
                        <span className="label muted">Between agents, never shown to the customer</span>
                        <pre className="chat-text is-internal">{r.agentNotes}</pre>
                      </>
                    )}
                  </details>
                  <div className="chat-acts">
                    <form action={attachChatAction} className="chat-act">
                      <input type="hidden" name="id" value={r.id} />
                      <div className="chat-act-row">
                        <Field id={`t-${r.id}`} label="Put on a case">
                          <input id={`t-${r.id}`} name="ticket" className="mono" defaultValue={r.suggestedTicket ?? ''} placeholder="CS-…" autoComplete="off" />
                        </Field>
                        <SubmitButton className="btn btn-line btn-sm" pendingLabel="Writing…">
                          Put on case
                        </SubmitButton>
                      </div>
                      <span className="hint">{r.suggestedTicket ? `The chat mentions ${r.suggestedTicket}. ` : ''}The case’s customer sees the transcript when the chat is theirs; otherwise it is an internal note.</span>
                    </form>
                    <form action={fileChatAction} className="chat-act">
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="contactId" value={who?.contactId ?? ''} />
                      <div className="chat-act-row">
                        <Field id={`n-${r.id}`} label="Or file a new case">
                          <input id={`n-${r.id}`} name="title" defaultValue={title} maxLength={200} disabled={!who} />
                        </Field>
                        {who ? (
                          <SubmitButton className="btn btn-line btn-sm" pendingLabel="Filing…">
                            File a case
                          </SubmitButton>
                        ) : (
                          <button className="btn btn-line btn-sm" type="button" disabled>
                            File a case
                          </button>
                        )}
                      </div>
                      <span className="hint">{who ? 'Origin Chat, for this contact, the transcript as its description.' : 'Needs a contact first.'}</span>
                    </form>
                    <form action={dismissChatAction} className="chat-act chat-act-end">
                      <input type="hidden" name="id" value={r.id} />
                      <SubmitButton className="link-u textbtn" pendingLabel="Setting aside…">
                        Set aside
                      </SubmitButton>
                      <span className="hint">Nothing for the CRM: a renewal in the wrong group, a test, spam.</span>
                    </form>
                  </div>
                  {sp.row === r.id && error && <p className="field-error chat-err">{error}</p>}
                </li>
              )
            })}
          </ol>
        ) : (
          <Empty label="Nothing waiting">Every support chat is on a case or set aside.</Empty>
        )}

        {inbox.done.length > 0 && (
          <>
            <h2 className="sub-head" style={{ marginTop: 'clamp(32px, 4cqw, 48px)' }}>
              Recently done
            </h2>
            <div className="mini-rows">
              {inbox.done.map((r) => {
                const inner = (
                  <>
                    <span className="t">{r.customerName || r.customerEmail || 'Visitor'}</span>
                    <span className="s">
                      {STATE_LABEL[r.state] ?? r.state}
                      {r.doneByName ? ` · ${r.doneByName}` : ''} · <When date={r.doneAt ?? r.endedAt} />
                    </span>
                    <span className="r">{r.ticket ?? ''}</span>
                  </>
                )
                return r.caseId ? (
                  <Link className="mini-row" href={`${WS}/cases/${r.caseId}`} key={r.id}>
                    {inner}
                  </Link>
                ) : (
                  <div className="mini-row" key={r.id}>
                    {inner}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </section>
    </>
  )
}
