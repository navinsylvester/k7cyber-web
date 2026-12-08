import 'server-only'
import configPromise from '@payload-config'
import { getPayload, type Where } from 'payload'

import { askable, courseRules, sortContent, toQuestion, toTrainingFile, type CourseRules, type Question, type TrainingFile } from '@/lib/partner/training-model'

import { toLCourse, toLModule, toLTrack, type ContentStatus, type LCourse, type LModule, type LTrack } from './model'
import { getLearningSettings } from './settings'

/* Reading the employee catalogue (decisions 1, 7): tracks, courses, modules and banks as L&D wrote them in the admin. Access is
   overridden here because every caller has passed the session helpers and then filters by status and audience itself. */

const db = () => getPayload({ config: configPromise })
type Doc = Record<string, unknown>
const BIG = 5000
export const rel = (id: string): number | string => (/^\d+$/.test(id) ? Number(id) : id)

export const listTracks = async (status: ContentStatus | 'all' = 'all'): Promise<LTrack[]> => {
  const payload = await db()
  const r = await payload.find({ collection: 'learning-tracks', where: status === 'all' ? {} : { status: { equals: status } }, limit: 500, depth: 0, sort: 'order', overrideAccess: true })
  return sortContent((r.docs as unknown as Doc[]).map(toLTrack))
}

export const listCourses = async (o: { trackIds?: string[]; ids?: string[]; status?: ContentStatus | 'all' } = {}): Promise<LCourse[]> => {
  const payload = await db()
  const and: Where[] = []
  if (o.status && o.status !== 'all') and.push({ status: { equals: o.status } })
  if (o.trackIds) {
    if (!o.trackIds.length) return []
    and.push({ track: { in: o.trackIds.map(rel) } })
  }
  if (o.ids) {
    if (!o.ids.length) return []
    and.push({ id: { in: o.ids.map(rel) } })
  }
  const r = await payload.find({ collection: 'learning-courses', where: and.length ? { and } : {}, limit: 2000, depth: 1, sort: 'order', overrideAccess: true })
  return sortContent((r.docs as unknown as Doc[]).map(toLCourse))
}

export const listModules = async (courseIds: string[], publishedOnly = true): Promise<LModule[]> => {
  if (!courseIds.length) return []
  const payload = await db()
  const and: Where[] = [{ course: { in: courseIds.map(rel) } }]
  if (publishedOnly) and.push({ status: { equals: 'published' } })
  const r = await payload.find({ collection: 'learning-modules', where: { and }, limit: BIG, depth: 1, sort: 'order', overrideAccess: true })
  return sortContent((r.docs as unknown as Doc[]).map(toLModule))
}

export const listQuestions = async (courseIds: string[]): Promise<Question[]> => {
  if (!courseIds.length) return []
  const payload = await db()
  const r = await payload.find({ collection: 'learning-questions', where: { course: { in: courseIds.map(rel) } }, limit: BIG, depth: 0, sort: 'createdAt', overrideAccess: true })
  return (r.docs as unknown as Doc[]).map(toQuestion)
}

export const bankSizes = async (courseIds: string[]): Promise<Map<string, number>> => {
  const out = new Map<string, number>()
  for (const q of askable(await listQuestions(courseIds))) out.set(q.courseId, (out.get(q.courseId) ?? 0) + 1)
  return out
}

export const loadCourse = async (id: string): Promise<LCourse | null> => {
  if (!/^\d+$/.test(id)) return null
  try {
    const payload = await db()
    return toLCourse((await payload.findByID({ collection: 'learning-courses', id: Number(id), depth: 1, overrideAccess: true })) as unknown as Doc)
  } catch {
    return null
  }
}

export const loadTrack = async (id: string): Promise<LTrack | null> => {
  if (!/^\d+$/.test(id)) return null
  try {
    const payload = await db()
    return toLTrack((await payload.findByID({ collection: 'learning-tracks', id: Number(id), depth: 0, overrideAccess: true })) as unknown as Doc)
  } catch {
    return null
  }
}

export const rulesFor = async (c: LCourse): Promise<CourseRules> => courseRules(c, (await getLearningSettings()).training)

export { toTrainingFile, type TrainingFile }
