import { sidebarRoute, startSession } from '@/lib/support/livechat-sidebar'

/* The sidebar's sign-in (09-portal-guide.md §4h): a LiveChat access token in, the frame's pass out. */

export const dynamic = 'force-dynamic'

export const POST = (req: Request) => sidebarRoute(req, (b) => startSession(String(b.accessToken ?? '')))
