import { requirePass, sidebarRoute, sidebarView } from '@/lib/support/livechat-sidebar'

/* What the sidebar shows for the chat the agent opened: the Dynamics contact, their cases, the care band, the portal's record. */

export const dynamic = 'force-dynamic'

export const POST = (req: Request) => sidebarRoute(req, (b) => sidebarView(requirePass(req), b.chatId))
