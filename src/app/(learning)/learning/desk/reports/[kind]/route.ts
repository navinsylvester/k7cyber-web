import { DESK } from '@/lib/learning/model'
import { complianceCsv, completionsCsv, overdueCsv, periodFrom } from '@/lib/learning/reports'
import { requireLearningRole } from '@/lib/learning/session'

/* The reports' CSVs: the same rows the page shows, to the same roles. */
export async function GET(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params
  await requireLearningRole(['learningAdmin', 'learningReporter'], `${DESK}/reports`)
  const url = new URL(req.url)
  const { fromIso, toIso } = periodFrom(url.searchParams.get('from') ?? undefined, url.searchParams.get('to') ?? undefined)
  const body = kind === 'compliance' ? await complianceCsv() : kind === 'overdue' ? await overdueCsv() : kind === 'completions' ? await completionsCsv(fromIso, toIso) : null
  if (body === null) return new Response('Not found', { status: 404 })
  const day = new Date().toISOString().slice(0, 10)
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="k7-learning-${kind}-${day}.csv"`, 'Cache-Control': 'private, no-store' } })
}
