# Employee learning portal: the build plan (written 2026-12-07)

K7's own people (sales, support, engineering, the Lab, marketing, everyone else) learn on a portal of their own, beside the
partner portal and on the same Payload CMS. This file is the plan and the cross-session state, like
`docs/partner-portal/02-build-plan.md`; `02-portal-guide.md` is "what is built". Read `CLAUDE.md`, `design-system/README.md`
and `docs/partner-portal/04-portal-guide.md` §7b–7c first: the learning engine (watched ranges, the test, certificates) is
the partner portal's, reused. Next 16 APIs differ from training data; check `node_modules/next/dist/docs/` before writing
route, cache or proxy code.

## 0. Working across sessions
- **Start of a session:** read §1 (status), the last entry of §8 (session log), then the milestone you are on in §5. Do not
  re-derive the decisions in §2; reopen one only with a reason written into the log.
- **End of a session:** tick the tasks in §5, move the state in §1, add a dated entry to §8 with what was verified
  (`npx tsc --noEmit`, `pnpm lint`, the tests, what was clicked) and what the next session starts with.
- Design-system changes follow `design-system/README.md` "Keeping it current" in the same commit (section 11, `LearningParts`).
- Nothing here touches Dynamics. Test people and courses carry the prefix `LP-TEST`.

## 1. Status at a glance
| milestone | what | state |
|---|---|---|
| L1 | Skeleton: route group, layout, section 11 CSS, the Microsoft door, settings global, the people directory with the HR CSV import, session helpers, header, homes | **built 2026-12-07** |
| L2 | Content and learning: tracks, courses, modules, question banks in `/admin`; the catalogue, course, module (video or *mark as read*), test, result; the desk's course ledger and sheet with the bank import; copy a partner course | **built 2026-12-07** |
| L3 | Assignments with due dates (everyone · departments · named people, a date or *within N days*, recurrence), the learner's *Assigned to you*, the manager's team view, the person sheet | **built 2026-12-07** |
| L4 | Notifications: the bell and mail (assigned, due soon, overdue to the person and the manager, passed, certificate), the daily sweep | **built 2026-12-07** |
| L5 | Certificates on certifying courses: number, PDF with QR (the partner generator), validity per course, recertification, revoke, verification for signed-in staff | **built 2026-12-07** |
| L6 | Reports: compliance per assignment by department, overdue, completions; CSV | **built 2026-12-07** |
| L7 | Hardening and go-live: the route-door test, the Entra assignment for all staff, SMTP, the scheduler | **open** (§6) |
| T1 | Tester round 1: five testers as Learning admins and `/admin` editors, three test reports each, the test code door (decision 11) | **set up 2026-12-08**; the testers' email is a Claude Doc |

## 2. Decisions (2026-12-07, Navin chose 1–4; the rest follow from them)
1. **A separate catalogue.** Employee content lives in its own collections (`learning-*`, admin group *Employee learning*),
   never in the partner ones, so nothing internal can reach a partner and the partner code stays untouched. Material both
   need is copied on demand: the desk's *Copy a partner course* makes a draft employee course with the partner course's
   modules (video references kept, uploaded files copied) and question bank.
2. **People are a Payload directory plus the HR export.** `learning-people` holds one row per employee: email (the identity),
   name, employee ID, department, designation, location, manager's email, joining date, status. A row is made on a person's
   first visit (name and email from Microsoft); L&D imports or edits the rest from an HR CSV on the desk. No Graph permission
   is needed. A manager is anyone whose email is another person's manager email; their team is their direct reports.
3. **Assignments are in v1.** L&D assigns a course to everyone, to departments or to named people, due on a date or within
   N days of reaching the person (new joiners included), optionally recurring every N months, optionally only counting
   completions from a course version on. Due soon and overdue are told to the person; overdue also to their manager.
4. **Certificates on certifying courses.** A course marked *certifying* issues a certificate on a pass (or on completion when
   it has no test): number `K7L-XXXXXX`, PDF with a QR drawn by the partner generator, valid for the course's months (blank:
   the setting; 0: never expires), reminders before expiry, the test reopening for recertification, revoke with a reason.
   Verification is a page for signed-in staff, not public.
5. **The door is Microsoft.** Any K7 workforce account signs in through the existing Entra provider (an `agent` session); no
   Dataverse access is needed, so a `NoDataverseAccess` session is fine here. Partner and customer sessions count for nothing
   under `/learning`. Development: the probe door when `SUPPORT_DEV_AGENT=probe`.
6. **Roles.** Every active person is a learner. Managers are derived (decision 2). The L&D roles live in
   `learning-settings.staff` by work email: *Learning admin* (the desk: courses, assignments, people, certificates, reports,
   settings) and *Learning reporter* (people and reports, read only). Content is written in `/admin` by a Payload user with the
   new role `learningEditor`. Development sessions hold every L&D role while `devStaffPass` is on, never in production.
7. **Who sees a course.** A track names the departments it is for (empty: everyone); a published course under such a track
   shows in the catalogue. An assignment opens its course to the people it reaches whatever the track says.
8. **Completion.** A video module completes at the union of watched ranges ≥ the required share (the partner rule). A module
   without a playable video (reading, a link, files) completes when the learner marks it read (the partner portal's open gap
   from session 29 does not apply here). A course with a test completes on a pass; a course without one when every published
   module is complete. Each completion is a `learning-completions` row (the compliance record), never recomputed away when
   modules change later.
9. **The engine is shared, the rows are not.** The employee portal imports the pure engine from
   `src/lib/partner/training-model.ts` (ranges, unlock, draw, grade, CSV) and the partner training components (player, paper,
   module list, review), mapping its rows onto those types (`userId` = the person, `orgId` empty). Moving the engine to a
   neutral `src/lib/training-engine/` is a refactor for when the partner tree is committed; nothing in it is partner-specific.
10. **Where.** `/learning/*` under its own root layout (route group `(learning)`), `noindex`, rendered per request, on
    section 09's chrome and section 10's training parts plus section 11 (`learning.css`). Off in production unless
    `LEARNING_PORTAL_ENABLED=1`. Files under `uploads/learning` and `uploads/learning-certificates`, served only through the
    portal's routes. Mail from `LEARNING_MAIL_FROM` through the shared `sendMail` (SMTP and the allowlist rule).
11. **A test code door (2026-12-08, Navin's choice for tester round 1).** The Microsoft door knows only the k7support.onmicrosoft.com
    tenant: one tester (Katherine) has no account there, and the LP-TEST reports placed under each tester have none at all. While
    `LEARNING_CODE_DOOR` lists addresses, those addresses sign in with a one-time code (shown on screen where no mail can go, as on
    the partner door) into a session of their own kind, `learner`, which only `/learning` accepts. For testing only: shut on a
    deployment whatever the variable says, re-checked on every request. It does not answer L7's question of how every employee
    reaches the Microsoft door in production.

## 3. Where it lives
- Routes: `src/app/(learning)/learning/…` (learner: home, courses, course, module, test, result, certificates, verify, team,
  profile, notifications, sign-in; desk: `/learning/desk/…` for courses, assignments, people, certificates, reports,
  settings); the player's `POST /learning/progress`; files `GET /learning/file/[id]`; the sweep `POST /api/learning/sweep`.
- Library: `src/lib/learning/` (`model.ts` pure and tested, `session.ts`, `people.ts`, `content.ts`, `learn.ts`,
  `assignments.ts`, `certificates.ts`, `certificate-pdf.ts`, `notify.ts`, `reports.ts`, `settings.ts`, `copy.ts`).
- Components: `src/components/learning/`. CSS: `src/app/(learning)/learning.css` (section 11).
- Tests: `tests/int/learning-*.int.spec.ts` (pure; `learning-db` with `LEARNING_DB_TESTS=1` and Postgres).

## 4. Data model (Payload, prefix `learning-`)
| collection | holds |
|---|---|
| `learning-tracks` | name, key, departments (empty: everyone), status, order |
| `learning-courses` | title, track, status, version, assessment (test · none), certifying, validityMonths, the test rules as overrides, copiedFrom |
| `learning-modules` | title, course, status, order, video (Vimeo · link · uploaded file), link (an outside page), reading, attachments, duration, requiredShare |
| `learning-questions` | the bank, the partner shape |
| `learning-files` | uploaded videos and documents (`uploads/learning`) |
| `learning-people` | the directory (decision 2) |
| `learning-progress` | person × module: watched ranges, share, position, completedAt, via (watched · read) |
| `learning-attempts` | the papers and answers, the partner shape |
| `learning-completions` | one row per course completion: person, course, version, at, via (test · modules), score |
| `learning-assignments` | course, audience (everyone · departments · people), due (date or days), recurMonths, minVersion, status |
| `learning-certificates` + `-certificate-files` | number, person, course, score, band, issued, expires, status, reminders, the PDF |
| `learning-notifications` | the bell and the mail record, with a `key` that makes the sweep's notices once-only |
| `learning-audit` | the trail: who did what to which record |
| global `learning-settings` | L&D staff and roles, departments, the test defaults, due-soon and new-joiner days, manager notices, certificate validity, reminders, bands, issuer, mail switch, `devStaffPass` |

## 5. Milestones and tasks
### L1 — skeleton, door, people
- [x] `(learning)` route group and root layout; `learning.css` (section 11) and `LearningParts` README; CHANGELOG
- [x] `learning-settings` global; `learning-people`; `learning-audit`; Payload role `learningEditor`
- [x] `proxy.ts` gate; `/learning/sign-in` (Microsoft, probe in development); `requireLearner()` makes the person row on first visit; `requireLearningRole()`
- [x] Header (Home · Courses · Certificates · Team for managers · Desk for L&D), the learner's home, the desk home
- [x] People ledger, person sheet (edit the facts), the HR CSV import with its template

### L2 — content and learning
- [x] Content collections in `/admin` for `learningEditor`; the record collections read-only there
- [x] Catalogue by track (departments) plus assigned courses; course page; module page with the player or *Mark as read*; test; result
- [x] Completion rows; the desk's course ledger and sheet with the bank import and template
- [x] *Copy a partner course* (draft, modules, files, bank)

### L3 — assignments and the team
- [x] `learning-assignments`; the desk's ledger, the new-assignment form, the assignment sheet with each person's state, close and reopen
- [x] The learner's *Assigned to you* with due dates on the home and the catalogue
- [x] `/learning/team` and `/learning/team/[personId]` for managers; the person's record on the desk

### L4 — notifications
- [x] `learning-notifications`, the bell, the notifications page; mail through `sendMail`
- [x] `POST /api/learning/sweep` (daily): assigned, due soon, overdue (person and manager), certificate reminders and expiry; *Run the sweep* on the desk

### L5 — certificates
- [x] Issue on a pass (or completion) of a certifying course, unless a current one stands outside the reminder window; PDF; emailed
- [x] My certificates, the certificate sheet, the file route, `/learning/verify/[number]`; the desk's ledger with revoke

### L6 — reports
- [x] Compliance per assignment by department, the overdue list, completions; one CSV each

### L7 — hardening and go-live (open)
- [ ] Production Entra: the agents registration has *Assignment required* for the support group; every employee who learns
      must be assigned (an *All employees* group), or learning gets its own OIDC-only registration (no Dataverse scope)
- [ ] `SMTP_URL`, `LEARNING_MAIL_FROM`; the scheduler calling `/api/learning/sweep` daily with `CRON_SECRET`
- [ ] The HR export: agree its columns with HR (the template's), and who imports it how often
- [ ] Move the engine to `src/lib/training-engine/` once the partner tree is committed (decision 9)

## 6. Open questions for L&D and HR
- The department list as HR names it (the settings hold it; the import accepts what HR sends and adds new names).
- Which courses are mandatory for whom on day one (security awareness, POSH, ISO 27001 awareness, product basics …).
- Whether managers should also see their reports' reports (v1: direct reports only).
- The signatory on employee certificates (v1: the issuer's name, no signature image).

## 8. Session log
- **2026-12-07 (1, Claude Code)** — Plan written; Navin chose decisions 1–4 (separate catalogue, Payload directory + HR CSV,
  assignments and the team view in v1, certificates on certifying courses). **L1–L6 built the same session** (`02-portal-guide.md`):
  13 collections and the global, the Payload role `learningEditor`, the proxy gate, 38 pages, routes and action files, section 11
  (`LearningParts`, `learning.css`), the seed `pnpm learning:seed-dev`. The partner portal's `certificate-pdf.ts` gained one additive
  export (`certificateKit`); nothing else on the partner side changed. Verified: tsc, ESLint, `pnpm test:int` (430 passed, 37 skipped;
  `learning-model` 21, `learning-routes` 7), and every flow walked in headless Chrome on a :3200 dev server (`02-portal-guide.md` §7).
  Found and fixed while walking: a race that made two progress rows for one module (the unique person × module index, a merge on the
  refused create, a reader that keeps the completed row); due days counted up instead of by calendar day; the named-people picker
  listed every employee (now pasted work emails, unknown ones refused); the home's ways in did not fit the side column. **The partner
  portal has the same progress race** (`partner-progress` has no unique index); not changed here. **Next session starts with L7**:
  the production Entra assignment (or a learning registration), SMTP and the scheduler, a `learning-db` test, then the content.
- **2026-12-08 — walk-through with Navin, and its fixes.** The whole portal walked in Navin's Chrome on `pnpm dev:side` (:3200):
  a course written in `/admin` by the Learning editor, its bank imported and assigned on the desk, taken by a learner to a certificate
  (K7L-7FHDN6), read by their manager, back on the desk (compliance, reports, the sweep, settings). Fixed from it: the second dev
  server bounced `/learning` to the tunnel (`AUTH_URL`; now the `dev:side` script); the player said *Next module →* under the last
  module on both portals (the page now passes *Back to the course →*); the manager's sheet of one report put the certificates in the
  side column with a scrollbar and linked them to the desk's certificate sheet, which refuses managers (now in the main column, linked
  to verification); a short assignment sent *Due soon* minutes after *Assigned* (`dueSoonCovered`: the sweep leaves it out when the
  assigned notice came inside the window; tested, and checked with assignment 5). L7 is still next.
- **2026-12-08 — from the partner portal's fixes.** The read panel moved to `partner.css` as P30's `mod-read` (the partner modules now
  use it; `lp-read` is gone, the look unchanged); a module whose video field holds an address the player cannot play (a YouTube link)
  and no outside page shows it as L5's *Open the video ↗* (`outsideVideo` from the shared `toModule`); the course page and the desk say
  how many questions the paper really holds (`paperSize`, `paperText`: the rule's count, or the whole askable bank when smaller). The
  partner progress race noted above is fixed there the same way (`docs/partner-portal/02-build-plan.md`, session 30). L7 is still next.
- **2026-12-08 — tester round 1 set up.** Navin named five testers (Rathna, Navin, Ashok, Jaishankar, Katherine) to get every role.
  Found in Entra: the Microsoft door's tenant is k7support.onmicrosoft.com; four testers sign in there with their UPNs (Jaishankar's
  Entra *Email* is blank, so his session carries his k7support.onmicrosoft.com UPN, not the k7computing.com address the CRM shows);
  Katherine has no account in the tenant. Navin chose the test code door (decision 11) over a guest invite. Built: `code-door.ts`
  (pure, tested), the `learning-code` provider and the `learner` session kind, the sign-in panel and `/learning/sign-in/code`; the
  support side now takes agents and customers by name (proxy, header, sign-in, register, `requireCustomer`, `optionalSession`) and
  the customer provider refuses any code but its own. `pnpm learning:seed-testers` (testers in the git-ignored
  `scripts/.learning-testers.json`): people, Learning admin rows, Payload Learning editors (passwords in the git-ignored
  `scripts/.learning-testers-passwords.txt`), three reports each, assignment 6 dated 2026-11-24 so every report Three is overdue,
  assignments 2–5 closed. Reports One and Two walked through the door in headless Chrome on `dev:side` (five passes and certificates,
  five first modules). Checked: Katherine through the door reaches home, Team (Three overdue, One done, Two in progress) and the desk;
  her session is sent to the sign-in pages on `/support/workspace`, `/support/cases`, `/partners/portal/k7` and `/partners/portal/deals`;
  unlisted addresses (another k7computing.com address, a tester's Microsoft UPN, a gmail lp-test address) are refused; both door pages at
  390px without overflow. tsc, ESLint, `learning-routes` (8), `learning-code-door` (4), `learning-model` (22). L7 is still next.
  Before the `/admin` accounts went out, the website template's open access was closed (it let any signed-in editor edit pages,
  menus, media and forms, read every form submission, and change any Payload user, the admin's password included): users are made
  and removed by an admin and otherwise edit only themselves; pages, the header and footer globals, forms and redirects are the
  admin's; form submissions are read by the admin only (anyone still submits); media is the admin's, Labs and marketing editors';
  categories the admin's and Labs editors'. Checked through `/api/access` and direct writes as the Learning and Marketing editors
  on the testers' build. Testers' build rebuilt twice (last `F9g9Ot90Q79Rp8yXP54O7`, 2026-12-08 14:34Z); the sweep run once at
  14:29Z (every tester has *Assigned* and their report Three's overdue notice). The testers' email is the Claude Doc
  https://claude.ai/artifact/X5xNJJS8EZu8izixcUNazw. Vijai (Microsoft, the k7support.onmicrosoft.com address his
  partner-portal sessions carried) added as the sixth tester the same evening, his reports walked through the tunnel.
