import { readdirSync, readFileSync, statSync } from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'

/* Every door of the learning portal, read from the source (docs/learning-portal/01-build-plan.md L7): each page and route under
   /learning checks the session (requireLearner, requireManager, requireLearningRole, tryLearner), every desk page and route an
   L&D role, every server action re-checks on the server before it writes, and the scheduled route takes the cron secret. A new
   file that forgets its door fails here. */

const ROOT = path.resolve(__dirname, '../../src/app/(learning)/learning')
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(path.join(dir, f)).isDirectory() ? walk(path.join(dir, f)) : [path.join(dir, f)]))
const files = walk(ROOT).filter((f) => /\/(page\.tsx|route\.ts|actions\.ts)$/.test(f))
const rel = (f: string) => path.relative(ROOT, f)
const src = (f: string) => readFileSync(f, 'utf8')

describe('the learning portal’s doors', () => {
  it('finds the files', () => {
    expect(files.length).toBeGreaterThan(30)
  })

  it('checks the session on every page and route but the door', () => {
    const open = files.filter((f) => !f.endsWith('actions.ts') && !rel(f).startsWith('sign-in/')).filter((f) => !/\b(requireLearner|requireManager|requireLearningRole|tryLearner)\(/.test(src(f)))
    expect(open.map(rel)).toEqual([])
  })

  it('asks for an L&D role on every desk page and route', () => {
    const desk = files.filter((f) => rel(f).startsWith('desk/') && !f.endsWith('actions.ts'))
    expect(desk.length).toBeGreaterThan(10)
    expect(desk.filter((f) => !/requireLearningRole\(\[/.test(src(f))).map(rel)).toEqual([])
  })

  it('keeps the team pages to managers', () => {
    const team = files.filter((f) => rel(f).startsWith('team/'))
    expect(team.filter((f) => !/requireManager\(/.test(src(f))).map(rel)).toEqual([])
  })

  it('re-checks the session in every exported server action', () => {
    for (const f of files.filter((x) => x.endsWith('actions.ts'))) {
      const text = src(f)
      expect(text.startsWith("'use server'")).toBe(true)
      const bodies = text.split(/\nexport async function /).slice(1)
      expect(bodies.length).toBeGreaterThan(0)
      for (const b of bodies) {
        const name = b.slice(0, b.indexOf('('))
        // The door's own actions open no record: the Microsoft and probe buttons, and the test code door, which asks
        // codeDoorAllows before it sends or uses a code.
        const door = /^(signOutAction|learningSignIn)$/.test(name) || (/^(requestLearningCode|verifyLearningCode|resendLearningCode)$/.test(name) && /\bcodeDoorAllows\(/.test(b))
        const gated = /\b(requireLearner|requireLearningRole|admin)\(/.test(b) || door
        expect(gated, `${rel(f)} ${name}`).toBe(true)
      }
    }
  })

  it('takes the cron secret on the sweep', () => {
    const sweep = readFileSync(path.resolve(__dirname, '../../src/app/api/learning/sweep/route.ts'), 'utf8')
    expect(sweep).toMatch(/cronAuthorised\(req\)/)
  })

  it('gates /learning in the proxy', () => {
    const proxy = readFileSync(path.resolve(__dirname, '../../src/proxy.ts'), 'utf8')
    expect(proxy).toMatch(/'\/learning', '\/learning\/:path\*'/)
    expect(proxy).toMatch(/session\?\.kind !== 'agent' && session\?\.kind !== 'learner'/)
  })

  it('keeps the learner kind to /learning', () => {
    const proxy = readFileSync(path.resolve(__dirname, '../../src/proxy.ts'), 'utf8')
    // The support side takes agents and customers by name, so a learner (or partner) session reads as signed out there.
    expect(proxy).toMatch(/session\.kind === 'agent' \|\| session\.kind === 'customer'/)
    const auth = readFileSync(path.resolve(__dirname, '../../src/auth.ts'), 'utf8')
    expect(auth).toMatch(/purpose !== 'sign-in' && r\.payload\.purpose !== 'register'/)
    expect(auth).toMatch(/LEARNING_OTP_PURPOSE \|\| !codeDoorAllows\(/)
    const session = readFileSync(path.resolve(__dirname, '../../src/lib/learning/session.ts'), 'utf8')
    expect(session).toMatch(/kind === 'learner' && !codeDoorAllows\(/)
  })
})
