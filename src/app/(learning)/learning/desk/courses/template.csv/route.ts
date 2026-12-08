import { DESK_COURSES } from '@/lib/learning/desk'
import { requireLearningRole } from '@/lib/learning/session'
import { CSV_TEMPLATE } from '@/lib/partner/training-model'

/* The question-bank template: the partner portal's columns, the same import rules. */
export async function GET() {
  await requireLearningRole(['learningAdmin'], `${DESK_COURSES}/template.csv`)
  return new Response(`﻿${CSV_TEMPLATE}\n`, { status: 200, headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="k7-learning-question-bank-template.csv"', 'Cache-Control': 'private, no-store' } })
}
