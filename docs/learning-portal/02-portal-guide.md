# The employee learning portal as built (L1–L6, 2026-12-07): routes, door, rules, how to run it

What exists after the first session of `01-build-plan.md`. That file is the plan and the cross-session state; this one is "what is
built", like `docs/partner-portal/04-portal-guide.md`. Nothing here touches Dynamics.

## 1. Run it
```
docker compose up -d                                        # Postgres
pnpm dev                                                    # site, admin and the portals on :3000 (push mode creates the learning-* tables)
pnpm learning:seed-dev [you@k7computing.com] [--editor]     # LP-TEST tracks, courses, people, one assignment; you into Customer Support
```
Then open `/learning` and sign in with Microsoft. Development sign-ins (the probe door, `SUPPORT_DEV_AGENT=probe`) hold every L&D role
while `learning-settings.devStaffPass` is on; a Microsoft sign-in needs its email on the settings' staff list (Desk → Settings, or
`/admin/globals/learning-settings`) to reach the desk. `--editor` makes `lp-test-editor@k7computing.com`, a Payload user with the
Learning editor role (password `PARTNER_DEV_EDITOR_PASSWORD`), for the `/admin` side. `.env` keys: `.env.example`, block *Employee
learning portal*. The testers' server is a production build: `scripts/serve.sh rebuild` after a change, as for the other portals.
A second dev server beside the testers' production build is `pnpm dev:side` (:3200). It sets `AUTH_URL` and `NEXT_PUBLIC_SERVER_URL`
to `http://localhost:3200`: Auth.js rebuilds the request URL from `AUTH_URL`, so with `.env`'s tunnel value the proxy would send
`/learning` to the tunnel (the :3000 build), and Payload's admin would call the other server. Microsoft sign-in does not work there
(the redirect URI is not registered); walk it with locally minted sessions, or through the test code door (§2).

**Testers (round 1, 2026-12-08).** `pnpm learning:seed-testers` reads the testers from `scripts/.learning-testers.json` (git-ignored:
key, name, the address their session carries, their `/admin` login) and makes each one a `learning-people` row, a Learning admin in
the settings, a Payload Learning editor (a new user's generated password goes to `scripts/.learning-testers-passwords.txt`, git-ignored,
for the portal team to hand over one by one; `--reset-passwords` makes new ones), and three LP-TEST reports managed by them,
`lp-test-<key>-1/2/3@k7computing.com`, which sign in through the test code door. It closes the earlier walk-throughs' assignments 2–5
and adds the named-people assignment *LP-TEST Code of conduct* (within 7 days, dated 2026-11-24) for every report Three, so those start
overdue. The session address matters: the Microsoft door's tenant is k7support.onmicrosoft.com, and a user whose Entra *Email* is blank
(Jaishankar's) arrives with the UPN, not the k7computing.com mailbox the CRM shows. Read it on the user's Entra profile before listing.

## 2. The door (decision 5)
`src/proxy.ts` sends any request under `/learning` without an agent session to `/learning/sign-in?next=…`; the sign-in page offers
*Sign in with Microsoft* (and the probe in development). The test code door (decision 11) is a second way in for testing only:
while `LEARNING_CODE_DOOR` lists addresses (`lp-test-*@k7computing.com,someone@k7computing.com`, `*` never crossing the @), the sign-in
page adds *Sign in with a code*; a listed address gets a six-digit code (the support door's signed token with the purpose
`learning-sign-in`, cookie `k7-learning-otp` on `/learning`, the mail allowlist and the per-address and per-client limits), shown on
`/learning/sign-in/code` where no mail can go (the partner door's rule), and the `learning-code` provider makes a session of the kind
`learner`. That kind counts under `/learning` only: the proxy and the support side take agents and customers by name, the partner side
partners and agents, and the customer provider refuses any code that is not the support door's own. `requireLearner()` re-checks a
learner session's address against the list on every request, so taking it off (or the door off) ends the session; shut on a deployment
whatever the variable says. `requireLearner()` (`src/lib/learning/session.ts`) finds the person by the
session's email or makes their `learning-people` row (source *signIn*), refuses a leaver (status *left*) back to the door with the
reason, and reads the L&D roles (`staffRolesFor`) and the direct reports on every request. A partner or customer session is told to
sign in with a K7 account. The support portal's `NoDataverseAccess` does not matter here.

## 3. Routes (`src/app/(learning)/learning/`, own root layout, `noindex`, `force-dynamic`, `portal.css` + `partner.css` + `learning.css`)
| route | who | what |
|---|---|---|
| `/learning/sign-in`, `/sign-in/code` | anyone | the door: Microsoft (and the probe in development); the test code door's two steps while it is open |
| `/learning` | everyone | hello, the counts, *Assigned to you*, *Carry on*, the latest notices, the ways in |
| `/learning/courses` (`?view=assigned`) | everyone | assigned courses first, one ledger per open track, assigned courses from other tracks |
| `/learning/courses/[courseId]` | who may take it | modules, the test or completion panel, the assignment, the attempts; *Confirm version N* on a no-test course |
| `…/[moduleId]` | who may take it | the player (P30) or the read panel (L4), the outside link (L5), reading, files |
| `…/test/[attemptId]`, `…/result` | the attempt's person | the paper (P31); the result and review (P32) |
| `POST /learning/progress` | who may take it | the player's watched ranges (same-origin) |
| `GET /learning/file/[id]` | who may take it | a module's uploaded video or document, Range requests honoured |
| `/learning/certificates`, `/[id]`, `/[id]/file` | holder, L&D | the person's certificates, one certificate with its QR, the PDF |
| `/learning/verify`, `/verify/[number]` | any employee | the number checked: genuine, state, holder, department, course, dates |
| `/learning/team`, `/team/[personId]` | managers | direct reports: overdue, due soon, done, next due; one report's record |
| `/learning/profile`, `/learning/notifications` | everyone | the person's facts and record; the bell |
| `/learning/desk` | L&D | counters, the active assignments, the trail, *Run the sweep* |
| `/learning/desk/courses`, `/[courseId]`, `/template.csv` | Learning admin | the ledger, *Copy a partner course*; one course with learners, bank and the CSV import |
| `/learning/desk/assignments`, `/new`, `/[id]` | Learning admin | the ledger with the compliance bar; the form; one assignment's people and departments, close or reopen |
| `/learning/desk/people`, `/[id]`, `/template.csv` | admin edits, reporter reads | the directory with filters, the HR import, add one; one person's facts, record, reports, trail |
| `/learning/desk/certificates`, `/[id]` | Learning admin | by view; revoke with a reason |
| `/learning/desk/reports`, `/[kind]` (CSV) | admin, reporter | compliance by assignment and department, overdue, completions in a period |
| `/learning/desk/settings` | Learning admin | staff and roles, departments, due clocks, test defaults, certificates, mail |
| `POST /api/learning/sweep` | the scheduler (`CRON_SECRET`) | daily: assignment notices, certificate expiry and reminders |

## 4. Library (`src/lib/learning/`)
`model.ts` (pure, tested: settings, roles, people and the HR CSV, audience, standing, assignments and due dates, compliance, the CSV
guard, certificate numbers and validity), `session.ts`, `people.ts`, `content.ts` (catalogue reads), `learn.ts` (catalogue, course and
module views, progress, mark read, the test, completion), `assignments.ts`, `certificates.ts` + `certificate-pdf.ts`, `notify.ts`,
`sweep.ts`, `desk.ts`, `reports.ts`, `copy.ts`, `audit.ts`, `settings.ts`. The engine is the partner portal's
(`src/lib/partner/training-model.ts`, `video.ts`, `files.ts`, `certificate-pdf.ts`'s `certificateKit`), the components the partner
training's (`Player.client.tsx`, `TestPaper.client.tsx`, `Training.tsx`, `Certificates.tsx`); rows are mapped onto its types with
`userId` = the person and `orgId` empty.

## 5. Data (Payload, admin group *Employee learning*)
Content, written by the `learningEditor` role: `learning-tracks`, `-courses`, `-modules`, `-questions`, `-files`. Portal-owned,
read-only in the admin: `learning-people`, `-progress` (unique per person × module), `-attempts`, `-completions`, `-assignments`,
`-certificates`, `-certificate-files`, `-notifications`, `-audit`; the global `learning-settings`. Files under `uploads/learning` and
`uploads/learning-certificates` (git-ignored).

## 6. Rules the code enforces
- A course is reached only when it is published and either its track is published and open to the person's department (none named:
  everyone; names compare without case or spaces) or an active assignment reaches the person. Anything else is a 404, files too.
- A video module completes at the union of watched ranges ≥ the module's, the course's or the setting's share (the partner rule); the
  server decides. A module without a playable video completes when the person marks it read (the read panel is P30's `mod-read`, shared
  with the partner portal since 2026-12-08); a video address the player cannot play (a YouTube link) is shown as L5's *Open the video ↗*
  when the module has no outside page. One progress row per person and module: a racing second create is refused by the unique index
  and merged into the first. The course page and the desk say how many questions the paper really holds (the rule's count, or the whole
  askable bank when smaller).
- A course with a test completes on a pass; without one, when every published module is complete. Each completion is a
  `learning-completions` row and is never undone by later content changes; a no-test course on a newer version is re-completed with
  *Confirm version N*.
- An assignment reaches active people only. It is due `dueDays` after it reaches the person (the later of its creation and their
  joining date, else the day their row was made), or on its date (someone who arrives after the date gets `newJoinerDays`). Any
  completion counts (from `minVersion` when set); a recurring one comes due again `recurMonths` after the newest completion. Due soon
  is the last `dueSoonDays`. States are computed, never stored. Named people are given as work emails and must be in the directory.
- Notices: a new assignment tells the people it reaches at once; the sweep tells newly reached people, due soon and overdue once per
  cycle (keyed notification rows; no due-soon when the assigned notice itself came inside the due-soon window, `dueSoonCovered`), and the manager on overdue when `notifyManagers` is on. Mail only through `sendMail` from
  `LEARNING_MAIL_FROM`, only with the settings' mail switch on; the bell always.
- A certifying course issues `K7L-XXXXXX` on a pass (or completion without a test) unless a current certificate stands outside the first
  reminder window; inside it, or after expiry or revocation, the new one supersedes the old. Validity: the course's months, else the
  setting's; 0 never expires. Revocation needs a reason, tells the holder, and reopens the test (*Recertify*); the completion stands.
- The desk: a Learning admin writes; a Learning reporter reads people and reports; every action re-checks the role on the server
  (`tests/int/learning-routes.int.spec.ts` reads every page, route and action for its door). The HR import updates only the columns a
  row fills, refuses bad rows by line, and a blank status never reactivates a leaver. Settings keep at least one Learning admin.
- Every move that matters writes a `learning-audit` row (imports, edits, assignments, completions, certificates).

## 7. Verified on 2026-12-07
`npx tsc --noEmit` clean; ESLint clean on the learning files; `pnpm test:int` 430 passed, 37 skipped (DB-gated files), with
`learning-model` (21) and `learning-routes` (7). Walked in headless Chrome against a dev server on :3200 with locally minted sessions:
the learner (home, catalogue, two modules marked read completing a no-test course, video progress through the route, a refused post
for another course's module, the test passed at 100%, certificate K7L-8GF7PS issued, its page, PDF and verification), the L&D desk
(HR import 2 added · 1 updated · 1 refused, a person edited, an assignment to Customer Support telling 4 people, a past date refused,
a named-people assignment refusing an unknown address, a partner course copied as a draft, a bank import with one row refused, the
sweep run twice with nothing new the second time, a certificate revoked, the three CSVs, settings saved with a new reporter), the
manager (team, one report, another person's record 404, the desk refused, overdue notices about two reports), a reporter (People and
Reports only), a leaver (held at the door), the Learning editor in `/admin` (learning content yes; partner training, settings and
writing people no), and 13 pages at 390px without overflow. The certificate PDF was rendered and read.

## 8. Not done
- Production Entra (L7): the agents registration has *Assignment required* for the support group in production; employees need to be
  assigned, or learning gets its own OIDC-only registration without the Dynamics scope.
- No database test file yet (`learning-db`); the flows were walked in a browser instead.
- Managers see direct reports only; no skip-level view. No per-person notification preferences; no digest.
- A revoked certificate does not undo the completion an assignment counts.
- The scheduler for `/api/learning/sweep` is the host's (not wired into `scripts/serve.sh`).
- Tester round 1 (2026-12-08): people 12–35 (six testers, each with reports One to Three; Vijai added the same evening), assignment 6 (report Three overdue), the
  walk-throughs' assignments 2–5 closed; reports One passed *LP-TEST Information security essentials* through the code door
  (certificates K7L-K6Y38E, -8B8TSJ, -SNN7FM, -HVNCEF, -XSHDMP, -VFZRET), reports Two watched its first module. `.env` holds
  `LEARNING_CODE_DOOR=lp-test-*@k7computing.com` plus the one tester without a Microsoft account.
- Test data left in the development database: the LP-TEST rows from the seed and the walk (people 1–8, courses 1–4 with course 4 a
  draft copy of partner course 45, assignments 1–3, certificate K7L-8GF7PS revoked). The walk-through of 2026-12-08 added course 5
  *LP-TEST Handling customer data* (modules 7–8, four questions), assignment 4 (Customer Support, within 7 days), Engineer One's
  attempt 2 and certificate K7L-7FHDN6, and `lp-test-ld@k7computing.com` as a Learning admin in `learning-settings`.
