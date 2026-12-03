'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import { userMessage } from '@/lib/dataverse'
import { attachChat, dismissChat, fileChat } from '@/lib/support/livechat'
import { ticketsIn } from '@/lib/support/livechat-model'
import { requireAgent } from '@/lib/support/session'

/* The chat inbox's three answers (09-portal-guide.md §4h), each written to Dynamics as the agent who clicks. */

const PATH = '/support/workspace/chats'
const back = (q: Record<string, string>): never => redirect(`${PATH}?${new URLSearchParams(q).toString()}`)

export async function attachChatAction(form: FormData): Promise<void> {
  const me = await requireAgent()
  const id = String(form.get('id') ?? '')
  const ticket = ticketsIn(String(form.get('ticket') ?? ''))[0]
  if (!ticket) back({ error: 'ticket', row: id })
  let done = { ticket: '', visible: true }
  try {
    const r = await attachChat(me, id, ticket!)
    done = { ticket: r.case.ticketnumber, visible: r.visible }
  } catch (e) {
    back({ error: 'failed', message: userMessage(e, 'agent').slice(0, 200), row: id })
  }
  revalidatePath('/support', 'layout')
  back({ ok: done.visible ? 'attached' : 'attached-internal', ticket: done.ticket })
}

export async function fileChatAction(form: FormData): Promise<void> {
  const me = await requireAgent()
  const id = String(form.get('id') ?? '')
  const contactId = String(form.get('contactId') ?? '')
  const title = String(form.get('title') ?? '').trim()
  if (!title) back({ error: 'title', row: id })
  if (!contactId) back({ error: 'contact', row: id })
  let created: { id: string; ticket: string } | null = null
  try {
    created = await fileChat(me, id, { title, contactId })
  } catch (e) {
    back({ error: 'failed', message: userMessage(e, 'agent').slice(0, 200), row: id })
  }
  revalidatePath('/support', 'layout')
  redirect(`/support/workspace/cases/${created!.id}?ok=created-chat`)
}

export async function dismissChatAction(form: FormData): Promise<void> {
  const me = await requireAgent()
  const id = String(form.get('id') ?? '')
  try {
    await dismissChat(me, id)
  } catch (e) {
    back({ error: 'failed', message: userMessage(e, 'agent').slice(0, 200), row: id })
  }
  revalidatePath('/support', 'layout')
  back({ ok: 'dismissed' })
}
