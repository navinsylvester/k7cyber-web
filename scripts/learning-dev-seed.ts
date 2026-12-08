/* Test content and people for the employee learning portal (docs/learning-portal/02-portal-guide.md §1):
     pnpm learning:seed-dev [you@k7computing.com] [--editor]
   Idempotent; every row carries LP-TEST (01-build-plan.md §0). Makes:
   - tracks: LP-TEST Onboarding (everyone) and LP-TEST Support engineering (Customer Support only);
   - courses: LP-TEST Information security essentials (two video modules on MDN's CC0 clips, a test of four questions, certifying,
     published under Onboarding), LP-TEST Code of conduct (no test: a reading module with a link and a reading module, under
     Onboarding) and LP-TEST Triage basics (one video module and a test, under Support engineering);
   - people: an LP-TEST manager and three reports (two in Customer Support, one in Sales), each lp-test-*@k7computing.com, and,
     when an address is given, you in Customer Support reporting to the LP-TEST manager;
   - one assignment: LP-TEST Information security essentials to everyone, due within 14 days.
   `--editor` makes (or resets) a Payload user with the Learning editor role, lp-test-editor@k7computing.com, whose password is
   PARTNER_DEV_EDITOR_PASSWORD in .env, for clicking the /admin side. */
import 'dotenv/config'
import config from '@payload-config'
import { getPayload } from 'payload'

const me = (process.argv[2] ?? '').startsWith('--') ? '' : (process.argv[2] ?? '').trim().toLowerCase()
const payload = await getPayload({ config })
type Doc = Record<string, unknown> & { id: number | string }

const upsert = async (collection: string, where: Record<string, unknown>, data: Record<string, unknown>): Promise<Doc> => {
  const found = await payload.find({ collection: collection as never, where: where as never, limit: 1, overrideAccess: true })
  if (found.docs[0]) {
    console.log(`${collection}: ${JSON.stringify(where)} exists`)
    return found.docs[0] as unknown as Doc
  }
  const doc = (await payload.create({ collection: collection as never, data: data as never, overrideAccess: true })) as unknown as Doc
  console.log(`${collection}: ${JSON.stringify(where)} created (${doc.id})`)
  return doc
}

const CLIP_A = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4'
const CLIP_B = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/friday.mp4'

const onboarding = await upsert('learning-tracks', { key: { equals: 'lp-test-onboarding' } }, { name: 'LP-TEST Onboarding', key: 'lp-test-onboarding', status: 'published', order: 10, departments: [], description: 'What everyone at K7 learns in their first month.' })
const support = await upsert('learning-tracks', { key: { equals: 'lp-test-support' } }, { name: 'LP-TEST Support engineering', key: 'lp-test-support', status: 'published', order: 20, departments: ['Customer Support'], description: 'For the support desk.' })

const security = await upsert('learning-courses', { title: { equals: 'LP-TEST Information security essentials' } }, { title: 'LP-TEST Information security essentials', track: onboarding.id, status: 'published', order: 10, version: 1, assessment: 'test', certifying: true, validityMonths: 12, questionsPerTest: 4, passMark: 75, timeLimitMinutes: 10, description: 'Phishing, passwords and the clean desk: the yearly refresher every employee takes.' })
const conduct = await upsert('learning-courses', { title: { equals: 'LP-TEST Code of conduct' } }, { title: 'LP-TEST Code of conduct', track: onboarding.id, status: 'published', order: 20, version: 1, assessment: 'none', certifying: false, description: 'The code and the policies that come with it. Read, then mark each module read.' })
const triage = await upsert('learning-courses', { title: { equals: 'LP-TEST Triage basics' } }, { title: 'LP-TEST Triage basics', track: support.id, status: 'published', order: 10, version: 1, assessment: 'test', certifying: false, questionsPerTest: 2, passMark: 50, description: 'Priority, severity and the first reply.' })

await upsert('learning-modules', { and: [{ course: { equals: security.id } }, { title: { equals: 'Spotting a phish' } }] }, { course: security.id, title: 'Spotting a phish', description: 'The five tells of a phishing mail.', video: CLIP_A, order: 10, status: 'published', reading: 'Check the sender’s domain, hover before you click, and report anything odd to the security desk.' })
await upsert('learning-modules', { and: [{ course: { equals: security.id } }, { title: { equals: 'Passwords and the clean desk' } }] }, { course: security.id, title: 'Passwords and the clean desk', description: 'A password manager, MFA everywhere, nothing on paper.', video: CLIP_B, order: 20, status: 'published', reading: 'Lock your screen when you stand up. Use the company password manager.' })
await upsert('learning-modules', { and: [{ course: { equals: conduct.id } }, { title: { equals: 'The code' } }] }, { course: conduct.id, title: 'The code', description: 'The code of conduct on the intranet.', link: 'https://example.com/k7-code-of-conduct', order: 10, status: 'published', reading: 'Read the code on the intranet page linked above. It covers conflicts of interest, gifts and confidentiality.' })
await upsert('learning-modules', { and: [{ course: { equals: conduct.id } }, { title: { equals: 'Raising a concern' } }] }, { course: conduct.id, title: 'Raising a concern', description: 'How and to whom.', order: 20, status: 'published', reading: 'Raise a concern with your manager, HR or the ethics line. Nobody is penalised for raising one in good faith.' })
await upsert('learning-modules', { and: [{ course: { equals: triage.id } }, { title: { equals: 'Priority and severity' } }] }, { course: triage.id, title: 'Priority and severity', video: CLIP_A, order: 10, status: 'published' })

const Q = (course: Doc, text: string, type: string, options: [string, boolean][]) => upsert('learning-questions', { and: [{ course: { equals: course.id } }, { text: { equals: text } }] }, { course: course.id, text, type, active: true, options: options.map(([t, correct]) => ({ text: t, correct })) })
await Q(security, 'A mail from a known colleague asks you to buy gift cards urgently. What do you do?', 'single', [['Buy them; it is urgent', false], ['Call the colleague on a known number and report the mail', true], ['Reply to ask why', false]])
await Q(security, 'Which two make an account safer? (choose all that apply)', 'multiple', [['Multi-factor authentication', true], ['A password manager', true], ['The same password everywhere', false]])
await Q(security, 'You may leave your laptop unlocked in the office if you are back in five minutes.', 'trueFalse', [['True', false], ['False', true]])
await Q(security, 'Where do you report a suspicious mail?', 'single', [['The security desk', true], ['Nowhere; delete it', false], ['The sender', false]])
await Q(triage, 'A customer’s whole fleet is down. What priority?', 'single', [['P1', true], ['P3', false]])
await Q(triage, 'Severity is how bad it is for the customer; priority is how soon we act.', 'trueFalse', [['True', true], ['False', false]])

const manager = await upsert('learning-people', { email: { equals: 'lp-test-manager@k7computing.com' } }, { email: 'lp-test-manager@k7computing.com', name: 'LP-TEST Manager', department: 'Customer Support', designation: 'Support Manager', employeeId: 'LPT-001', status: 'active', source: 'import', joinedOn: '2020-01-06T00:00:00.000Z' })
await upsert('learning-people', { email: { equals: 'lp-test-engineer-1@k7computing.com' } }, { email: 'lp-test-engineer-1@k7computing.com', name: 'LP-TEST Engineer One', department: 'Customer Support', designation: 'Support Engineer', employeeId: 'LPT-002', managerEmail: manager.email, status: 'active', source: 'import', joinedOn: '2024-06-03T00:00:00.000Z' })
await upsert('learning-people', { email: { equals: 'lp-test-engineer-2@k7computing.com' } }, { email: 'lp-test-engineer-2@k7computing.com', name: 'LP-TEST Engineer Two', department: 'Customer Support', designation: 'Support Engineer', employeeId: 'LPT-003', managerEmail: manager.email, status: 'active', source: 'import', joinedOn: '2026-12-01T00:00:00.000Z' })
await upsert('learning-people', { email: { equals: 'lp-test-sales@k7computing.com' } }, { email: 'lp-test-sales@k7computing.com', name: 'LP-TEST Seller', department: 'Sales', designation: 'Account Manager', employeeId: 'LPT-004', managerEmail: manager.email, status: 'active', source: 'import', joinedOn: '2023-02-01T00:00:00.000Z' })
if (me.includes('@')) {
  const found = await payload.find({ collection: 'learning-people', where: { email: { equals: me } }, limit: 1, overrideAccess: true })
  if (found.docs[0]) {
    await payload.update({ collection: 'learning-people', id: found.docs[0].id, data: { department: 'Customer Support', managerEmail: manager.email, status: 'active' } as never, overrideAccess: true })
    console.log(`learning-people: ${me} moved into Customer Support under ${manager.email}`)
  } else await upsert('learning-people', { email: { equals: me } }, { email: me, department: 'Customer Support', managerEmail: manager.email, status: 'active', source: 'desk' })
}

await upsert('learning-assignments', { and: [{ course: { equals: security.id } }, { note: { equals: 'LP-TEST: the yearly refresher.' } }] }, { course: security.id, courseTitle: 'LP-TEST Information security essentials', audience: 'everyone', dueMode: 'days', dueDays: 14, recurMonths: 12, note: 'LP-TEST: the yearly refresher.', status: 'active', createdBy: 'learning-dev-seed' })

if (process.argv.includes('--editor')) {
  const password = process.env.PARTNER_DEV_EDITOR_PASSWORD
  if (!password) console.error('--editor needs PARTNER_DEV_EDITOR_PASSWORD in .env')
  else {
    const email = 'lp-test-editor@k7computing.com'
    const found = await payload.find({ collection: 'users', where: { email: { equals: email } }, limit: 1, overrideAccess: true })
    if (found.docs[0]) await payload.update({ collection: 'users', id: found.docs[0].id, data: { password, roles: ['learningEditor'] }, overrideAccess: true })
    else await payload.create({ collection: 'users', data: { email, name: 'LP-TEST Learning editor', roles: ['learningEditor'], password }, overrideAccess: true })
    console.log(`users: ${email} is a Learning editor (password PARTNER_DEV_EDITOR_PASSWORD)`)
  }
}
process.exit(0)
