import { NextResponse } from 'next/server'

import { cronAuthorised } from '@/lib/cron-auth'
import { drainChats, liveChatConfig } from '@/lib/support/livechat'

/* The live chat drain (09-portal-guide.md §4h): chats the webhook recorded but did not finish (a slow Dynamics, a restart, a
   LiveChat error), retried up to five times each. Called every minute by `scripts/support-watch.sh` with the cron secret; runs as
   the service identity. */

export const dynamic = 'force-dynamic'

let running: Promise<unknown> | null = null

export async function POST(req: Request): Promise<Response> {
  if (!cronAuthorised(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!liveChatConfig()) return NextResponse.json({ skipped: true, reason: 'live chat is not configured' })
  if (running) return NextResponse.json({ skipped: true, reason: 'a pass is still running' })
  try {
    const p = drainChats(10)
    running = p
    const r = await p
    return NextResponse.json({ processed: r.length, states: r.map((x) => x.state) })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  } finally {
    running = null
  }
}

export async function GET(): Promise<Response> {
  return NextResponse.json({ error: 'POST with the cron secret' }, { status: 405 })
}
