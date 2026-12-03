import { after, NextResponse } from 'next/server'

import { liveChatConfig, processChat, recordEndedChat } from '@/lib/support/livechat'
import { parseWebhook, webhookSecretMatches } from '@/lib/support/livechat-model'

/* LiveChat's webhook (docs/support-portal/14-live-chat.md §4, 09-portal-guide.md §4h): registered for `chat_deactivated` with
   LIVECHAT_WEBHOOK_SECRET as its secret_key. The answer is quick and carries nothing: the row is written, and the chat is read and
   routed after the response (the per-minute drain picks up anything this misses). */

export const dynamic = 'force-dynamic'

export async function POST(req: Request): Promise<Response> {
  const cfg = liveChatConfig()
  if (!cfg || !cfg.webhookSecret) return NextResponse.json({ error: 'Live chat is not configured' }, { status: 404 })
  const call = parseWebhook(await req.json().catch(() => null))
  if (!call || !webhookSecretMatches(call.secretKey, cfg.webhookSecret)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (call.action !== 'chat_deactivated') return NextResponse.json({ ignored: call.action })
  if (!call.chatId || !call.threadId) return NextResponse.json({ error: 'No chat or thread id' }, { status: 400 })
  const { id, created } = await recordEndedChat(call)
  if (created) after(() => processChat(id).then((r) => console.info(`[livechat] ${call.threadId} ${r.state}: ${r.detail}`)))
  return NextResponse.json({ ok: true })
}

export async function GET(): Promise<Response> {
  return NextResponse.json({ error: 'POST from LiveChat' }, { status: 405 })
}
