import { NextResponse } from 'next/server'

import { cronAuthorised } from '@/lib/cron-auth'
import { runSweep } from '@/lib/learning/sweep'

/* The learning sweep (L4): a scheduler calls it daily with `Authorization: Bearer <CRON_SECRET>`. Assignment notices (assigned,
   due soon, overdue to the person and their manager) once per cycle, certificate expiry and reminders. The same pass sits behind
   *Run the sweep* on the learning desk. */

export const dynamic = 'force-dynamic'

export async function POST(req: Request): Promise<Response> {
  if (!cronAuthorised(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    return NextResponse.json({ ...(await runSweep()), at: new Date().toISOString() })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}

export async function GET(): Promise<Response> {
  return NextResponse.json({ error: 'POST with the cron secret' }, { status: 405 })
}
