import { DESK, PEOPLE_CSV_TEMPLATE } from '@/lib/learning/model'
import { requireLearningRole } from '@/lib/learning/session'

/* The HR export's template: the columns the people import reads, with three sample rows. */
export async function GET() {
  await requireLearningRole(['learningAdmin'], `${DESK}/people/template.csv`)
  return new Response(`﻿${PEOPLE_CSV_TEMPLATE}\n`, { status: 200, headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="k7-learning-people-template.csv"', 'Cache-Control': 'private, no-store' } })
}
