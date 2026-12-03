import { caseFromChat, requirePass, sidebarRoute } from '@/lib/support/livechat-sidebar'

/* A new case from this chat (POST { chatId, title }): the chat's contact, origin Chat; the transcript follows when the chat ends. */

export const dynamic = 'force-dynamic'

export const POST = (req: Request) => sidebarRoute(req, (b) => caseFromChat(requirePass(req), b.chatId, b.title))
