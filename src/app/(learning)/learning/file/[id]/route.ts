import { learningFileFor, serveLearningFile } from '@/lib/learning/learn'
import { tryLearner } from '@/lib/learning/session'

/* The only way to a learning file (a module's uploaded video or document): a signed-in employee who may take a course whose
   published module uses it. `?inline=1` opens it in the browser; Range requests are honoured. Anything else is a 404. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await tryLearner()
  if (!me) return new Response('Sign in first', { status: 401 })
  const { id } = await params
  const file = await learningFileFor(me, id)
  if (!file) return new Response('Not found', { status: 404 })
  const inline = new URL(req.url).searchParams.get('inline') === '1' || /^video\//.test(file.mime)
  return serveLearningFile(file, req, { inline })
}
