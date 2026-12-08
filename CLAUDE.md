# K7 CyberSecurity enterprise website

One Next.js 16 app with Payload 3 inside it: the public site and the CMS admin (`/admin`) are the same deployable. Server-rendered, never a SPA: every page is HTML from the server with static generation and on-publish revalidation, because SEO and analytics are the point of the site.

@AGENTS.md

## Layout
- `src/` — the app. `src/app/(frontend)` is the public site, `src/app/(payload)` the admin. Collections in `src/collections`, blocks in `src/blocks`, globals in `src/Header` and `src/Footer`, config in `src/payload.config.ts`.
- `design-system/` — K7 Design Language 2.1: `tokens.json` is the source of truth, `tokens.css` is generated from it and imported by `src/app/(frontend)/globals.css`, `components/bundle.css` is the reference CSS each React component must reproduce, `components/<Name>/README.md` the rules per part. Read `design-system/README.md` before touching any UI.
- The design system is kept current with the code. Any change to how a part looks updates, in the same commit, its README (`LabsParts` and `SupportParts` for sections 08 and 09), the reference CSS, its `preview.html` when the markup changes, the artboards in `designs/` that show it, and a line in `design-system/CHANGELOG.md` plus the note in `design-system.json`. The checklist is `design-system/README.md`, "Keeping it current".
- `designs/` — the approved page designs (Claude Design artboards) per template. Build pages to match these.
- `docs/page-shapes.md` — which blocks each page template is made of, and the Payload collections/globals/blocks model.
- `content/source/` — the content doc export the pages are written from.

## K7 Labs (Resources → Research)
- Routes under `src/app/(frontend)/research/`: landing (one-time designed page in code), `lab-blog` (listing, search `?q=`, `category/[...path]`, `author/[slug]`, `[slug]`, `feed.xml`), `vulnerability-information` (table with `?cve&product&severity&sort&dir&page`, `export.csv`, `import` for the CSV batch), `vulnerability/[slug]`, `top-threats` (+ `[slug]`), `threat-reports` (+ `lead` POST and `download/[id]`, token-gated when the report is gated).
- Collections in `src/collections/research/` plus the rewritten `Posts`. Data access goes through `src/lib/research/data.ts`, cached under the `research` and `research_<collection>` tags that the collection hooks revalidate.
- The research parts of the design system live in `src/app/(frontend)/research.css` (section 08 · Labs). Components in `src/components/research/`.
- Migration from labs.k7computing.com: `pnpm migrate:labs --phase=data|posts|all` reads the MariaDB container that holds the WordPress dump (see scripts/migrate-labs.ts); it writes `migration/report*.json` and `migration/redirects.csv`. Pattern redirects for the old URLs are in `redirects.ts`.
- Report PDFs live in `uploads/reports/` (ignored by git) and are only served through the download route.

## Decisions (do not reopen)
- Postgres (`@payloadcms/db-postgres`), Lexical rich text, `@payloadcms/plugin-seo` and `plugin-form-builder`.
- Dark is the default theme; the user's explicit choice is honoured, the OS preference is not.
- Fonts are self-hosted through `next/font` (Archivo with the `wdth` axis, IBM Plex Mono); no Google Fonts `<link>`.
- shadcn variables map onto the K7 tokens in `globals.css`; radius is always 0, no shadows, hover is an inversion.
- Hosting is undecided. Nothing cloud-specific in the code. Local only for now.
- K7 Labs pages (WordPress) migrate later, after the CMS is proven on the static templates.

## Commands
| Purpose | Command |
| --- | --- |
| Start Postgres (port 5434) | `docker compose up -d` |
| Dev server (site + admin on :3000) | `pnpm dev` |
| Types, lint | `npx tsc --noEmit`, `pnpm lint` |
| Regenerate Payload types after a schema change | `pnpm generate:types` |
| Production build | `pnpm build` |

Local dev uses Payload's push mode (schema synced on start). Credentials in `.env` are local throwaways.

## Support portal (Dynamics 365 / Dataverse) — built on UAT from 2026-10-13
- Start at `docs/support-portal/README.md`; it orders the reading. `09-portal-guide.md` is the state of the build:
  routes, the three sign-in doors (Entra for agents, one-time code for customers, probe token in development),
  the rules the code enforces, and what is not done. Field/API facts are in
  `docs/support-portal/03-metadata-summary.md`; `05-metadata-full.md` is grep-only.
- Production Dataverse (`k7crm.crm8.dynamics.com`) is live for 65 agents and stays **read-only**:
  the Dataverse client must hard-refuse any non-GET call to the production host. Development
  runs against **UAT** (`k7crmuat.crm8.dynamics.com`, since 2026-10-12): a shared sandbox whose
  support schema is synced from production (`scripts/dataverse-schema-sync.py`) and seeded with
  recent cases (`scripts/dataverse-seed.py --since`); `scripts/dataverse-uat-automation.py`
  pauses its case automation around a seed and keeps customer-facing items off. Rules in
  `07-production-safety.md` §1–1c.
- Routes under `src/app/(portal)/support/...` (own root layout, `portal.css` = design-system section 09),
  client in `src/lib/dataverse/` (write guard first), domain in `src/lib/support/` (`session.ts` gives
  `requireAgent()` / `requireCustomer()`; every customer query carries `customerScopeFilter`). Parts in
  `src/components/support/`. Tests: `tests/int/support-*.int.spec.ts` (no tenant needed).
- Development sign-in: the Microsoft door works for agents (verified 2026-10-15). `SUPPORT_DEV_AGENT=probe` in `.env`
  also opens the probe-user door; `SUPPORT_DEV_SERVICE=probe` only lets the customer side use the probe token in place
  of the missing service app. `SUPPORT_DEV_SHOW_CODE=1` shows customers' one-time codes on the verify page while no
  `SMTP_URL` is set. On any host other people can reach: door off, `SUPPORT_MAIL_ALLOWLIST` set (mail and codes go
  only to listed addresses/domains; the on-screen code needs it off localhost).
- Manager view at `/support/workspace/manage` (agents with a manager role, 09 §4c): KPI cards, engineer efficiency, SLA violation
  report, the at-risk board and the prevention sweep (`POST /api/support/sla/sweep` with `CRON_SECRET`). Targets, business hours,
  KPI cards and rules are configured on `/manage/kpis` and stored in the Payload global `support-settings`; the sweep log is the
  collection `support-sla-events`. The SLA engine (`src/lib/support/sla.ts`) is pure and tested without a tenant.
- CSAT (09 §4d, built 2026-10-14): the survey on resolved cases (portal, emailed token link `/support/csat/[token]`, or recorded by an agent), stored in
  the Payload collections `support-csat` and `support-care-flags`, never in the CRM. Low scores open a follow-up on `/manage/csat` and mark the customer
  "handle with care" (`careFrom` in `src/lib/support/csat-model.ts`), shown beside the customer on case heads, lists and customer pages. The sweep's
  CSAT pass emails surveys only for the cases `csat.inviteMode` allows (default: portal cases) and only through `SMTP_URL`.
- Notifications (09 §4g, built 2026-11-27 for TR-26): the support workspace's bell and email on the partner portal's pattern
  (`src/lib/support/notify.ts`, catalogue in `notify-model.ts`, rows in `support-notifications`). Only the SLA clocks and KPI targets
  notify (plus case events: assigned, the customer wrote, escalated, a low rating); five clocks counted in shift hours (`sla.ts` shifts;
  follow-up, pick-up and Lab in `clocks.ts`). The watch (`watch.ts`, `POST /api/support/notify/watch` every minute, started by
  `scripts/serve.sh up`) compares each active case with `support-case-watch` and tells; who hears what is set on `/manage/notifications`.
- Live chat (09 §4h, built 2026-12-02; `docs/support-portal/14-live-chat.md` is the study and the decisions): K7's LiveChat licence
  6189501 (Business, 9 seats, about 5,500 chats a month) joined to support by a custom build, not the marketplace connector. Pieces:
  - the customer's chat button, which loads LiveChat only on click and carries a signed hint (contact, account, case);
  - `POST /api/support/livechat/webhook` (`chat_deactivated`) → Payload `support-chats` → a verified case chat onto its case, the
    rest into `/support/workspace/chats`;
  - the drain every minute with the watch;
  - the agent sidebar `/support/livechat/sidebar` (route group `(livechat)`, framed by LiveChat's agent app): Sign in with LiveChat for
    a pass sent as a bearer, the customer's contact and cases, *Put this chat on it* (the transcript follows at the chat's end) and *New
    case from this chat*. A Text account cannot install it (no Developer Console), so it was tested in a local stand-in for the agent app;
  - *Chat with us* in the landing page footer (`HomeFooter`, `siteLauncher()`, `LIVECHAT_GROUP_SITE`): anonymous chats, loaded on the press.

  Config is `LIVECHAT_*` in `.env`. Development uses a separate LiveChat trial licence, never 6189501, until the pilot.
- Product desk (support → principal support → engineering and Lab in Yodiz): designed in `docs/support-portal/10-product-desk.md`,
  **phase A built 2026-10-14** (09 §4f): `/support/product` (principal support's inbox, items, settings) and `/support/workspace/product`
  (the desk's side), the *Escalate to product* panel and band on the case sheet. Items are a bridge record in Payload (`product-*`
  collections, `product-settings` global); the tracker sits behind `src/lib/support/tracker/` (link-only now, Yodiz in phase B); the CRM
  mirror writes notes, tasks, the status reason and the `k7_rfe`/`k7_defect` rows (an enhancement is an RFE, a defect or detection a defect),
  as the acting agent, logged in `product-mirror`; the old RFEs tab is merged into the desk; samples never enter the portal.
- Tester round 1 (2026-10-24): `docs/support-portal/13-tester-round-1.md` is the fix list (TR-01…TR-15, decisions D-1…D-4) with a
  status table and a session log; all TR items closed the same day, the decisions D-1…D-3 wait on the support lead. Testers are
  served by the production build through the tunnel: `scripts/serve.sh rebuild` after any change (not `pnpm dev`).
- `scripts/dataverse-probe.py` queries Dataverse from the shell (`DV_*` in `.env`); its
  token cache `scripts/.token_cache.json` and any `spec/` output are git-ignored.

## Partner portal (M1–M4 built 2026-10-22, M5–M10 on 2026-10-23, M11 on 2026-10-24: all eleven milestones built)
- Start at `docs/partner-portal/README.md`. `02-build-plan.md` is the plan and the cross-session state: status table,
  decisions, milestones M0–M11 with tick-boxes, traceability and a session log to update at the end of every session.
  `01-requirements.md` is the source document (Vijaichristopher, 2026-10-06) converted verbatim, with an appendix of gaps;
  `03-dynamics-exploration.md` is the sales side of Dynamics as found on UAT and the field mappings (partner = `alletec_partnername`
  on the opportunity, no schema change). The portal is for a new product and starts fresh (create-only mirror, no matching
  or import of existing customers, partners or deals). The learning side (training, certificates) is the last phase (M10–M11).
- Built (M1, `04-portal-guide.md` is the state): route group `src/app/(partner)/` under `/partners/portal/…` with its own root layout
  (`portal.css` + `partner.css` = design-system section 10, `PartnerParts`); the partner door (`partner` Auth.js provider: the support
  one-time code with purpose `partner-sign-in`, `kind: 'partner'`), `src/proxy.ts` gates, `src/lib/partner/` (`session.ts` gives
  `requirePartner()` / `requireK7Role()`; every partner query goes through `orgWhere(me.scope)`), collections `partner-orgs`, `-users`,
  `-audit`, `-notifications` and the global `partner-settings` (K7 roles by work email, not Dataverse roles), `notify()` and the bell,
  `audit()`. `pnpm partner:seed-dev <email>` makes the PP-TEST organisation and a Partner Admin for development. Tests:
  `tests/int/partner-*.int.spec.ts` (`partner-notify` needs `PARTNER_DB_TESTS=1` and Postgres).
- Built since: the join flow and the applications queue (M2), the organisation and its users (M3), deal registration with the opportunity
  through the outbox (M4), the dashboard read back from the CRM (M5), the collateral library edited in `/admin` and read at
  `/partners/portal/collateral` with a 200 MB cap (M6; Payload's one upload limit is now 200 MB, the other upload collections capped by
  `src/collections/uploadLimit.ts`), schemes and eligibility (M7), notifications, templates, the approval SLA and reports (M8),
  hardening (M9: `docs/partner-portal/05-staging-and-go-live.md` is the runbook; the scheduled routes share `src/lib/cron-auth.ts`,
  every run is a `partner-job-runs` row read by `/partners/portal/k7/operations` and `GET /api/partners/health`; the CRM mirror has
  per-feature switches under `crm.enabled` for the go-live gate; `scripts/backup.sh` / `restore.sh`; `tests/int/partner-routes`
  scans every route and action for its door), training (M10: `src/lib/partner/training*.ts`, `video.ts`, the `partner-tracks` … `-attempts`
  collections under the admin group *Partner training*, the Payload role `trainingEditor`) and certificates (M11: `src/lib/partner/certificates*.ts`,
  `certificate-pdf.ts` drawing the PDF with pdf-lib on the TTFs in `design-system/assets/fonts`; `partner-certificates` + `-certificate-files`;
  the public `/partners/verify/[id]`; the daily `POST /api/partners/certificates/sweep`; the organisation's standing mirrored onto
  `partner-orgs.certificate`, which the deal gate reads; `deals.requireCertificate` on in the development settings). Next: launch (the
  go-live gate in `05-staging-and-go-live.md` §5) and the M0 items that wait on people.

## Employee learning portal (L1–L6 built 2026-12-07)
- Start at `docs/learning-portal/01-build-plan.md` (plan, decisions, state, session log); `02-portal-guide.md` is what is built. For K7's
  own people (sales, support, engineering, everyone), separate from the partner portal's training: own collections `learning-*`
  (admin group *Employee learning*, Payload role `learningEditor`), own route group `src/app/(learning)/` under `/learning`
  (`learning.css` = design-system section 11, `LearningParts`), library `src/lib/learning/` (`session.ts` gives `requireLearner()`,
  `requireManager()`, `requireLearningRole()`), parts in `src/components/learning/`. Tests: `tests/int/learning-*.int.spec.ts`.
- The door is the existing Microsoft (agent) session for any K7 employee; no Dataverse needed. The person is a `learning-people` row
  made on the first visit and filled from HR's CSV on the desk; a manager is anyone named as someone's manager email. L&D roles
  (Learning admin, Learning reporter) by work email in the global `learning-settings`.
- The engine is the partner portal's (`src/lib/partner/training-model.ts`, the player, the paper, the certificate PDF kit): rows are
  mapped onto its types. Assignments (everyone · departments · named people; a date or within N days; recurring; a minimum version)
  are computed per person from `learning-completions`, never stored; the daily `POST /api/learning/sweep` (CRON_SECRET) tells
  assigned, due soon, overdue (and the manager), and expires and reminds certificates (`K7L-XXXXXX`).
- `pnpm learning:seed-dev [you@k7computing.com] [--editor]` makes the LP-TEST tracks, courses, people and an assignment.
- Tester round 1 (2026-12-08): `pnpm learning:seed-testers` reads the git-ignored `scripts/.learning-testers.json` (testers as Learning admins,
  `/admin` Learning editors, three `lp-test-<key>-N` reports each). The test code door (decision 11, `LEARNING_CODE_DOOR` in `.env`) lets listed
  addresses in with an on-screen code as a `learner` session, which counts under `/learning` only; shut on a deployment.

