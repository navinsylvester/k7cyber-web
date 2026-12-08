import 'server-only'
import configPromise from '@payload-config'
import { existsSync } from 'fs'
import path from 'path'
import { getPayload } from 'payload'

import { TRAINING_DIR } from '@/collections/partner/PartnerTraining'

import { laudit, type LActor } from './audit'
import { loadTrack } from './content'
import { toLCourse, type LCourse } from './model'

/* *Copy a partner course* (decision 1): material both audiences need is copied, never shared. The partner course's title,
   description, test rules, modules (video references kept; uploaded videos and documents copied into learning-files) and question
   bank become a **draft** employee course under the chosen track, which L&D reviews and publishes in the admin. The partner side
   is only read. */

const db = () => getPayload({ config: configPromise })
type Doc = Record<string, unknown>
const s = (v: unknown): string => (v === null || v === undefined ? '' : String(v))
const relDoc = (v: unknown): Doc | null => (typeof v === 'object' && v !== null ? (v as Doc) : null)

export type PartnerCourseChoice = { id: string; title: string; trackName: string; status: string; version: number; modules: number; questions: number }

export const partnerCourseChoices = async (): Promise<PartnerCourseChoice[]> => {
  const payload = await db()
  const [courses, modules, questions] = await Promise.all([
    payload.find({ collection: 'partner-courses', limit: 1000, depth: 1, sort: 'title', overrideAccess: true }),
    payload.find({ collection: 'partner-modules', limit: 10000, depth: 0, overrideAccess: true }),
    payload.find({ collection: 'partner-questions', limit: 20000, depth: 0, overrideAccess: true }),
  ])
  const count = (docs: Doc[], id: string) => docs.filter((d) => s(relDoc(d.course)?.id ?? d.course) === id).length
  return (courses.docs as unknown as Doc[]).map((c) => ({ id: s(c.id), title: s(c.title), trackName: s(relDoc(c.track)?.name), status: s(c.status), version: Number(c.version) || 1, modules: count(modules.docs as unknown as Doc[], s(c.id)), questions: count(questions.docs as unknown as Doc[], s(c.id)) }))
}

export type CopyResult = { ok: true; course: LCourse; modules: number; files: number; questions: number; missingFiles: string[] } | { ok: false; error: string }

export const copyPartnerCourse = async (partnerCourseId: string, trackId: string, actor: LActor): Promise<CopyResult> => {
  if (!/^\d+$/.test(partnerCourseId)) return { ok: false, error: 'Choose a partner course.' }
  const track = await loadTrack(trackId)
  if (!track) return { ok: false, error: 'Choose the track the copy goes under.' }
  const payload = await db()
  let src: Doc
  try {
    src = (await payload.findByID({ collection: 'partner-courses', id: Number(partnerCourseId), depth: 0, overrideAccess: true })) as unknown as Doc
  } catch {
    return { ok: false, error: 'No such partner course.' }
  }
  const [mods, qs] = await Promise.all([
    payload.find({ collection: 'partner-modules', where: { course: { equals: Number(partnerCourseId) } }, limit: 1000, depth: 1, sort: 'order', overrideAccess: true }),
    payload.find({ collection: 'partner-questions', where: { course: { equals: Number(partnerCourseId) } }, limit: 10000, depth: 0, overrideAccess: true }),
  ])
  const created = (await payload.create({
    collection: 'learning-courses',
    overrideAccess: true,
    depth: 1,
    data: { title: s(src.title), track: Number(track.id), status: 'draft', description: s(src.description), assessment: 'test', certifying: false, order: Number(src.order) || 100, version: 1, passMark: src.passMark ?? null, timeLimitMinutes: src.timeLimitMinutes ?? null, questionsPerTest: src.questionsPerTest ?? null, requiredShare: src.requiredShare ?? null, showAnswers: s(src.showAnswers) || 'default', copiedFrom: `partner course ${partnerCourseId} v${Number(src.version) || 1}` } as never,
  })) as unknown as Doc
  const courseId = Number(created.id)
  const fileMap = new Map<string, number>()
  const missing: string[] = []
  const copyFile = async (f: Doc | null): Promise<number | null> => {
    if (!f?.filename) return null
    const key = s(f.id)
    if (fileMap.has(key)) return fileMap.get(key)!
    const full = path.join(TRAINING_DIR, s(f.filename))
    if (!full.startsWith(TRAINING_DIR + path.sep) || !existsSync(full)) {
      missing.push(s(f.filename))
      return null
    }
    const doc = (await payload.create({ collection: 'learning-files', overrideAccess: true, depth: 0, data: { uploadedBy: actor.email } as never, filePath: full })) as unknown as Doc
    fileMap.set(key, Number(doc.id))
    return Number(doc.id)
  }
  for (const m of mods.docs as unknown as Doc[]) {
    const videoFile = await copyFile(relDoc(m.videoFile))
    const attachments: number[] = []
    for (const a of Array.isArray(m.attachments) ? m.attachments : []) {
      const id = await copyFile(relDoc(a))
      if (id) attachments.push(id)
    }
    await payload.create({ collection: 'learning-modules', overrideAccess: true, depth: 0, data: { title: s(m.title), course: courseId, status: s(m.status) === 'published' ? 'published' : 'draft', description: s(m.description), video: videoFile ? '' : s(m.video), videoFile, order: Number(m.order) || 100, durationSeconds: m.durationSeconds ?? null, requiredShare: m.requiredShare ?? null, reading: s(m.reading), attachments } as never })
  }
  for (const q of qs.docs as unknown as Doc[]) {
    const options = (Array.isArray(q.options) ? q.options : []).map((o) => ({ text: s((o as Doc).text), correct: Boolean((o as Doc).correct) }))
    await payload.create({ collection: 'learning-questions', overrideAccess: true, depth: 0, data: { course: courseId, type: s(q.type) || 'single', text: s(q.text), options, explanation: s(q.explanation), active: q.active !== false, topic: s(q.topic) } as never })
  }
  const course = toLCourse(created)
  await laudit({ actor, object: 'learning-courses', objectId: course.id, objectLabel: course.title, action: 'course.copied', from: `partner course ${partnerCourseId}`, to: `${track.name} · draft`, comment: `${mods.docs.length} modules, ${fileMap.size} files, ${qs.docs.length} questions${missing.length ? `; files missing on disk: ${missing.join(', ')}` : ''}` })
  return { ok: true, course, modules: mods.docs.length, files: fileMap.size, questions: qs.docs.length, missingFiles: missing }
}
