import { linkChat, requirePass, sidebarRoute, unlinkChat } from '@/lib/support/livechat-sidebar'

/* Put this chat on a case (POST { chatId, ticket }), or take that back while the chat runs (DELETE { chatId }). */

export const dynamic = 'force-dynamic'

export const POST = (req: Request) => sidebarRoute(req, (b) => linkChat(requirePass(req), b.chatId, b.ticket))

export const DELETE = (req: Request) => sidebarRoute(req, async (b) => (await unlinkChat(requirePass(req), b.chatId), { ok: true }))
