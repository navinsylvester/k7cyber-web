import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { Flash } from '@/components/learning/Parts'
import { FileTag } from '@/components/partner/Collateral'
import { Player } from '@/components/partner/Player.client'
import { ModuleList, WatchLine } from '@/components/partner/Training'
import { fileKind } from '@/lib/partner/collateral-model'
import { moduleComplete } from '@/lib/partner/training-model'
import { COURSES, fileUrl, loadModuleFor } from '@/lib/learning/learn'
import { LEARNING } from '@/lib/learning/model'
import { requireLearner } from '@/lib/learning/session'

import { markReadAction } from '../../../actions'

export const metadata: Metadata = { title: 'Module' }

const host = (u: string): string => {
  try {
    return new URL(u).host
  } catch {
    return u
  }
}

/* One module: the player and its watched line (a video module), or the read panel (decision 8: a module without a video is
   completed by the learner's word); the outside link, the reading and the files beneath; the course's modules beside it. */
export default async function ModulePage({ params, searchParams }: { params: Promise<{ courseId: string; moduleId: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ courseId, moduleId }, sp] = await Promise.all([params, searchParams])
  const me = await requireLearner(`${COURSES}/${courseId}/${moduleId}`)
  const view = await loadModuleFor(me, courseId, moduleId)
  if (!view) notFound()
  const { course, module: m, mine, required, source, prev, next, index, modules, progress, rules, readOnly } = view
  const share = mine ? Math.min(1, mine.share) : 0
  const complete = Boolean(mine?.completedAt) || (!readOnly && moduleComplete(share, required, mine?.duration))
  const courseHref = `${COURSES}/${course.id}`
  const paragraphs = m.reading.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
  // The module's outside page, else a video address the player cannot play (a YouTube link typed as the video).
  const link = m.link || m.outsideVideo
  return (
    <section className="sheet ws g-paper">
      <div className="ws-head">
        <div className="ws-head-main">
          <span className="label muted">
            <Link className="link-u" href={COURSES}>
              Courses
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
            <Player source={source} postUrl={`${LEARNING}/progress`} moduleId={m.id} courseId={course.id} initial={{ ranges: mine?.ranges ?? [], duration: m.durationSeconds ?? mine?.duration ?? null, position: mine?.lastPosition ?? 0, share, complete }} required={required} nextHref={next ? `${courseHref}/${next.id}` : courseHref} nextLabel={next ? 'Next module →' : 'Back to the course →'} />
          ) : null}
          {link ? (
            <a className="lp-link" href={link} target="_blank" rel="noopener noreferrer">
              <strong>{m.link ? 'Open the page ↗' : 'Open the video ↗'}</strong>
              <span className="host">{host(link)}</span>
            </a>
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
                    <a className="tag" href={`${fileUrl(f.id)}?inline=1`} target="_blank" rel="noopener">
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
                  You marked this module read{mine?.completedAt ? ` on ${mine.completedAt.slice(0, 10).split('-').reverse().join('-')}` : ''}.
                </p>
              ) : (
                <p>{!m.link && m.outsideVideo ? 'This module’s video plays outside the portal. When you have watched it' : `This module has no video. When you have read it${m.link ? ' and the page it links to' : ''}`}{m.attachments.length ? ' and its files' : ''}, mark it read and it counts.</p>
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
          ) : !source ? (
            <WatchLine share={0} required={required} duration={null} complete={false} noVideo />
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
