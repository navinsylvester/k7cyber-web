import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { FileTag } from '@/components/partner/Collateral'
import { Flash } from '@/components/partner/Parts'
import { Player } from '@/components/partner/Player.client'
import { ModuleList } from '@/components/partner/Training'
import { fileKind } from '@/lib/partner/collateral-model'
import { requirePartner } from '@/lib/partner/session'
import { loadModuleFor, PARTNER_TRAINING, trainingFileUrl } from '@/lib/partner/training'
import { moduleComplete } from '@/lib/partner/training-model'
import { dmy } from '@/lib/support/format'

import { markReadAction } from '../../actions'

export const metadata: Metadata = { title: 'Module' }

const host = (u: string): string => {
  try {
    return new URL(u).host
  } catch {
    return u
  }
}

/* One module (FR-TRN-02, 03): the player with the watched line, the reading material and the files beneath, the course's
   module list beside it with this one marked, the next module once this one is complete. A module without a playable video
   (reading only, an unsupported link, files) ends on the read panel instead: *Mark as read* completes it. Reached only
   through a course the user may take. */
export default async function ModulePage({ params, searchParams }: { params: Promise<{ courseId: string; moduleId: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ courseId, moduleId }, sp] = await Promise.all([params, searchParams])
  const me = await requirePartner(`${PARTNER_TRAINING}/${courseId}/${moduleId}`)
  const view = await loadModuleFor(me, courseId, moduleId)
  if (!view) notFound()
  const { course, module: m, mine, required, source, prev, next, index, modules, progress, rules, readOnly } = view
  const share = mine ? Math.min(1, mine.share) : 0
  const complete = Boolean(mine?.completedAt) || (!readOnly && moduleComplete(share, required, mine?.duration))
  const courseHref = `${PARTNER_TRAINING}/${course.id}`
  const paragraphs = m.reading.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
  // A video the player cannot play (a YouTube link, say) is linked from the read panel; watching it there is on the learner's word.
  const outside = m.outsideVideo ? (
    <a className="link-u" href={m.outsideVideo} target="_blank" rel="noopener noreferrer">
      {host(m.outsideVideo)} ↗
    </a>
  ) : null
  return (
    <section className="sheet ws g-paper">
      <div className="ws-head">
        <div className="ws-head-main">
          <span className="label muted">
            <Link className="link-u" href={PARTNER_TRAINING}>
              Training
            </Link>{' '}
            ·{' '}
            <Link className="link-u" href={courseHref}>
              {course.title}
            </Link>{' '}
            · module {String(index + 1).padStart(2, '0')} of {String(modules.length).padStart(2, '0')}
          </span>
          <h1 className="h-util">{m.title}.</h1>
          {m.description ? <p className="lede">{m.description}</p> : null}
        </div>
        <div className="ws-actions">
          {prev ? (
            <Link className="link-u" href={`${courseHref}/${prev.id}`}>
              ← Previous
            </Link>
          ) : null}
          {next ? (
            <Link className="link-u" href={`${courseHref}/${next.id}`}>
              Next →
            </Link>
          ) : (
            <Link className="link-u" href={courseHref}>
              The course →
            </Link>
          )}
        </div>
      </div>
      {sp.error && <Flash kind="error">{sp.error}</Flash>}
      <div className="phome mod-layout">
        <div>
          {source ? (
            <Player source={source} postUrl={`${PARTNER_TRAINING}/progress`} moduleId={m.id} courseId={course.id} initial={{ ranges: mine?.ranges ?? [], duration: m.durationSeconds ?? mine?.duration ?? null, position: mine?.lastPosition ?? 0, share, complete }} required={required} nextHref={next ? `${courseHref}/${next.id}` : courseHref} nextLabel={next ? 'Next module →' : 'Back to the course →'} />
          ) : null}
          {paragraphs.length ? (
            <div className="mod-reading">
              <h2>Reading</h2>
              {paragraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          ) : null}
          {m.attachments.length ? (
            <div className="mod-files">
              <h2>Files</h2>
              <ul className="msg-att">
                {m.attachments.map((f) => (
                  <li key={f.id}>
                    <a className="tag" href={`${trainingFileUrl(f.id)}?inline=1`} target="_blank" rel="noopener">
                      <FileTag name={f.name} size={f.size} kind={fileKind(f.mime, f.name)} /> {f.name}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {readOnly ? (
            <div className={`mod-read${complete ? ' is-done' : ''}`}>
              <h2>{complete ? 'Read' : 'Done reading?'}</h2>
              {complete ? (
                <p>
                  You marked this module read{mine?.completedAt ? ` on ${dmy(mine.completedAt)}` : ''}.{outside ? <> Its video is on {outside}.</> : null}
                </p>
              ) : outside ? (
                <p>
                  This module’s video plays outside the portal, on {outside}. When you have watched it{paragraphs.length ? ' and read the module' : ''}{m.attachments.length ? ' and its files' : ''}, mark it read and it counts towards the test.
                </p>
              ) : (
                <p>This module has no video. When you have read it{m.attachments.length ? ' and its files' : ''}, mark it read and it counts towards the test.</p>
              )}
              {complete ? (
                <Link className="btn btn-line btn-sm" href={next ? `${courseHref}/${next.id}` : courseHref}>
                  {next ? 'Next module →' : 'Back to the course →'}
                </Link>
              ) : (
                <form action={markReadAction}>
                  <input type="hidden" name="courseId" value={course.id} />
                  <input type="hidden" name="moduleId" value={m.id} />
                  <button className="btn btn-primary" type="submit">
                    Mark as read{next ? ' and go on' : ''} →
                  </button>
                </form>
              )}
            </div>
          ) : null}
        </div>
        <aside className="ws-side">
          <div>
            <h2>In this course</h2>
            <ModuleList modules={modules} progress={progress} rules={rules} href={(x) => `${courseHref}/${x.id}`} current={m.id} />
          </div>
        </aside>
      </div>
    </section>
  )
}
