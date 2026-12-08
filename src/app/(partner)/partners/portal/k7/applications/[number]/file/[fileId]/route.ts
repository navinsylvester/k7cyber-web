import path from 'path'

import { serveStoredFile } from '@/lib/partner/files'
import { applicationFileById, findByNumber } from '@/lib/partner/registration'
import { tryK7 } from '@/lib/partner/session'

/* A supporting document on an application (tester round, 2026-12-07), for a signed-in Channel Manager, and only for the
   application the file belongs to. The bytes live under uploads/partner-applications, outside public/. */
const APPLICATION_FILE_DIR = path.resolve(process.cwd(), 'uploads/partner-applications')

export async function GET(req: Request, { params }: { params: Promise<{ number: string; fileId: string }> }) {
  const me = await tryK7()
  if (!me) return new Response('Sign in first', { status: 401 })
  if (!me.roles.includes('channelManager')) return new Response('No access', { status: 403 })
  const { number, fileId } = await params
  const [app, file] = await Promise.all([findByNumber(number), applicationFileById(fileId)])
  if (!app || !file?.name || file.applicationId !== app.id) return new Response('Not found', { status: 404 })
  return serveStoredFile(APPLICATION_FILE_DIR, file, req, { inline: /^image\/|^application\/pdf$/.test(file.mime) })
}
