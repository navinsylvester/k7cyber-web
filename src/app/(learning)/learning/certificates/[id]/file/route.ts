import { certificateBytes, loadCertificateFor, servePdf } from '@/lib/learning/certificates'
import { tryLearner } from '@/lib/learning/session'

/* The certificate PDF: the holder's own, or any for L&D. Drawn again and stored if the file was lost. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await tryLearner()
  if (!me) return new Response('Sign in first', { status: 401 })
  const { id } = await params
  const c = await loadCertificateFor(me, id)
  if (!c) return new Response('Not found', { status: 404 })
  return servePdf(await certificateBytes(c), { inline: new URL(req.url).searchParams.get('inline') === '1' })
}
