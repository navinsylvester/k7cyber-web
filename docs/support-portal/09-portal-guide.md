# The portal as built (2026-10-13): routes, sign-in, rules, how to run it

What exists in the repo after the first build session, how the pieces fit, and what to check before
trusting a page. Read `08-implementation-plan.md` for the intent; this file is the state.

## 1. Run it
```
docker compose up -d            # Postgres for Payload (the portal itself stores nothing in Payload)
pnpm dev                        # site + admin + portal on :3000
python3 -I scripts/dataverse-probe.py get WhoAmI   # once: device sign-in, writes scripts/.token_cache.json
```
`.env` (local, git-ignored) needs, beyond the Payload keys: `DATAVERSE_URL` (UAT), `AUTH_SECRET`,
`DATAVERSE_WRITES_ENABLED=1`, and in development `SUPPORT_DEV_AGENT=probe` and
`SUPPORT_DEV_SHOW_CODE=1`. `.env.example` lists them with comments.

**A host other people can reach** (2026-10-15, `11-staging-readiness.md` §7): swap `SUPPORT_DEV_AGENT=probe` for
`SUPPORT_DEV_SERVICE=probe` (the customer side keeps the probe token as its service identity, the probe sign-in door
closes and any session it minted ends) and set `SUPPORT_MAIL_ALLOWLIST` (addresses and `@domains`): mail goes only to
listed recipients, the rest is logged as suppressed, and the one-time-code steps refuse unlisted addresses before any
contact lookup. The on-screen code is shown off localhost only when that list is set. `scripts/dev-tunnel.sh up|down` runs
the Cloudflare quick tunnel and sets or clears `AUTH_URL`, which Auth.js and `session.ts` then use in place of the request's
host (the tunnel rewrites it to localhost).

**How testers are served** (2026-10-24, `13-tester-round-1.md` TR-02): behind the tunnel, run the production server, not
`next dev`. Through the tunnel Chrome kept dev chunks that a dropped transfer had cut short (the dev server's weak ETags
revalidate a broken copy into place for good), and React then never hydrated; production chunks are content-hashed.
```
scripts/serve.sh rebuild     # stop, pnpm build, next start detached on :3000 (log: scripts/.server.log, git-ignored)
scripts/serve.sh up|down|status
```
After a code change, `rebuild`. The script stops the server by pid; `pkill -f "next …"` also kills the shell that runs it.
`next start` sets NODE_ENV=production, which would switch off the development fallbacks this machine relies on (the probe token as
the customer side's service identity, the on-screen code, the partner portal default); `K7_LOCAL_BUILD=1` in `.env` keeps them
(`src/lib/env.ts` `isDeployed()`), and `serve.sh` refuses to start without it. Never set it on a real deployment.
`pnpm dev` stays for working alone on localhost. The portal routes send
`Cache-Control: … no-transform` (`next.config.ts`): without it Cloudflare's Email Address Obfuscation rewrote every email in
the HTML into a link and a decoding script, and React's hydration failed on any page that shows an address.

Then open http://localhost:3000/support (customers) or http://localhost:3000/support/sign-in?agent=1
(agents). Tests: `pnpm test:int` runs `tests/int/support-*.int.spec.ts` (guard, FetchXML shaping,
OData helpers, status mapping, one-time codes, sanitiser) without a tenant.

## 2. Sign-in: three doors, one Auth.js instance (`src/auth.ts`)
| door | who | how | session |
|---|---|---|---|
| `microsoft-entra-id` | agents | Entra ID OIDC with scope `…/user_impersonation`; the delegated Dataverse token and refresh token live in the encrypted JWT and are read server-side with `getToken` (never through `session`) | `kind: 'agent'`, `userId` = systemuserid from `WhoAmI` |
| `customer` | customers | a six-digit one-time code by email (`src/lib/support/otp.ts`): the code's hash and the registration details ride in a signed, ten-minute token in an httpOnly cookie; five attempts; the contact is created (`registerContact`) or matched (`findContactByEmail`, newest-modified active wins) when the code verifies | `kind: 'customer'`, `contactId`, `accountId` |
| `dev-agent` | developers | **development only** (`SUPPORT_DEV_AGENT=probe`, never in production builds): reuses the python probe's device-code refresh token so the workspace runs against UAT as the probe user. The Microsoft door has worked since 2026-10-15, so this is a convenience, not a necessity; `SUPPORT_DEV_SERVICE=probe` keeps the probe token for the customer side with this door shut | `kind: 'agent'`, `dev: true` |

`src/proxy.ts` (Next 16's middleware) gates `/support/workspace/*` to agents and `/support/cases*`,
`/support/profile` to a session; `/support`, `/support/kb*`, sign-in, register and verify are public.
Customer Dataverse calls run as the service identity (`{ kind: 'service' }`): client credentials when
`DATAVERSE_CLIENT_ID/SECRET` exist (`06-entra-setup.md` §B, not created yet), else the probe token in
development. Every customer query carries `customerScopeFilter` (contact, their account, primary
contact; active or resolved only).

**Decision to confirm (open):** `01-requirements.md` §5.1 chose Entra External ID for customer identity.
The portal's own one-time-code flow was built first because the External ID tenant does not exist
yet and the hosted sign-in page cannot carry the design system. Keeping the built flow is a real
option (one less tenant, the whole journey in the K7 language); if External ID is still wanted, add a
generic OIDC provider in `src/auth.ts` and reuse `registerContact`/`findContactByEmail` from the
`customer` provider's `authorize`.

## 3. Routes
```
/support                      help centre: search, three ways in, top articles, one signal sheet; counters when signed in
/support/sign-in              customers (email → code) and the agent door (Microsoft, dev probe)
/support/register             four details → code → contact created on verify
/support/verify               the code; shows it inline in development when no SMTP_URL
/support/cases                my cases (open | closed, with "Rate us" on unrated closed cases), /new (guided form), /[ticket] (track, conversation, reply, reopen, "How did we do?" on a closed case), attachment downloads
/support/csat/[token]         the emailed survey (public; the signed token is the authorisation; ?score= pre-selects the tile clicked in the email)
/support/kb, /kb/[KA-number]  published, non-internal articles
/support/profile              contact details, organisation, licences/contracts
/support/workspace            agent home: my counters, my active cases, queue items, 14-day trend, status spread
/support/workspace/cases      the 21 saved views by name (?view=&q=&sort=&dir=&page=; a care mark before the customer; a search says it ran in the view and links to the search of all cases), /new (?customer=&sel=contact:<id>|account:<id>), /[id] (timeline, details, related, action panels incl. Customer satisfaction; care band under the head), attachments
/support/workspace/search     cases (number, title, incident ID, the case email, the customer or primary contact's email, their phones when the query looks like a number; "20 of N" and ?all=1), contacts, accounts, articles
/support/workspace/dashboards/active-cases | service-manager
/support/workspace/queues     items I am working on, public queues, pick / release
/support/workspace/customers  contacts and accounts: search, pages (care band, satisfaction history, the manager's care-flag panel; cases "25 of N", ?cases=all), create, edit (state → city picker through /workspace/geo/cities)
/support/workspace/kb         read, draft, edit (publishing stays in Dynamics)
/support/workspace/products   the active catalogue by family
/support/workspace/product    the desk's side of the product loop (§4f): questions from product, released items to tell the customer, mine, all open;
                              ?view=rfes|defects are the CRM's own RFE and defect lists (the old /workspace/rfe redirects here; /rfe/[id] and /rfe/new stay for rows without a case)
/support/product              principal support's inbox (§4f): to triage with the triage clock, waiting on the desk, with product with the cadence, released
  …/items (+ /[number])       every item as a ledger (?state&team&kind&priority&q&sort&dir&page); the item: head, clocks, impact strip, hand-off, cases, thread, actions
  …/settings                  leads: teams, principal support, priorities and clocks, the CRM mirror switches, notifications
  …/evidence/[id]             an evidence file, served only to a signed-in agent
  …/no-access                 where an agent who is not principal support or a lead lands
/support/workspace/manage     manager view (§4c): overview (KPI cards, SLA strip, trend, top engineers; ?period=7d|30d|90d|mtd)
  …/engineers (+ /[id])       engineer efficiency as cards or a sortable ledger (?view=cards|table&sort=&dir=&all=1); one engineer against the team
  …/sla (+ /export.csv)       SLA violation report: compliance, breakdowns (?by=), trend, the ledger of breaches (?kind&state&owner&priority&vertical&page) and its CSV
  …/csat (+ /export.csv)      customer satisfaction (§4d): CSAT, average, response rate, distribution, trend, the follow-up queue of unhappy customers, breakdowns (?by=), the ledger (?score&owner&fu&source&q&page) and its CSV
  …/unhappy (+ /export.csv)   unhappy customers for management (§4e): low scores and their share, why (product · support · licensing), by product family, week by week, repeat customers, the ledger of low scores with the manager's classification (?area&reason&product&owner&fu&q&page) and its CSV
  …/at-risk                   the prevention board: cases past target, at risk or unanswered, the rules' verdicts, quick actions, sweep log (?state=&owner=&page=)
  …/kpis                      configuring support KPIs: targets, business hours, KPI cards and their targets, prevention rules, CSAT, who is a manager
  …/no-access                 where a non-manager agent lands
/support/workspace/chats      the live chat inbox (§4h): support chats that named no case; put on a case, file a case, set aside
/api/support/livechat/webhook POST from LiveChat (`chat_deactivated`, LIVECHAT_WEBHOOK_SECRET): records the chat, reads and routes it after the answer (§4h)
/api/support/livechat/drain   POST with the cron secret: retries chats the webhook could not finish (§4h)
/support/livechat/sidebar     the agent sidebar LiveChat's agent app frames beside a chat (§4h); its own root layout, group (livechat)
/api/support/livechat/sidebar/session|chat|link|case   the sidebar's API: a LiveChat token for a pass, then the pass as a bearer (§4h)
/api/support/sla/sweep        POST with `Authorization: Bearer $CRON_SECRET` (body `{"live":true}` for a live run): the scheduled prevention sweep, which also runs the CSAT pass (§4d)
```
Code: `src/lib/dataverse/` (client with the production guard, token sources, OData and FetchXML
helpers), `src/lib/support/` (one file per area; `session.ts` gives `requireAgent()` /
`requireCustomer()`), `src/components/support/` (parts), `src/app/(portal)/` (its own root layout,
`portal.css` = section 09 of the design system, plus the per-area CSS files merged later).

## 4. Rules the code enforces
- Writes: `assertWriteAllowed` runs before any network call; production hosts refuse every non-GET
  (`tests/int/support-guard.int.spec.ts` pins it); UAT needs `DATAVERSE_WRITES_ENABLED=1`.
- Saved views run from their own FetchXML (`shapeFetchXml`): the portal adds page, count, a sort
  override, search conditions and `returntotalrecordcount`; it never re-implements a view's filter.
  (The plan said `?savedQuery=`; FetchXML gives paging by page number and server-side sort.)
- Dashboards run each chart's aggregate FetchXML with the root filters of the view it is bound to,
  as the model-driven app does; twelve groups plus "Other".
- Customer visibility: emails on the case are shown; notes only when written through the portal
  (subject `Portal: …` from customers, `Reply to customer…` from agents). Internal notes never leave
  the workspace. Cancelled and merged cases are hidden; resolved cases can be reopened for 14 days.
- Reference data (products, categories, geography, agents, teams, queues, views, chart definitions)
  is memoised per process for an hour (`src/lib/support/memo.ts`); per-user lists are never cached.
- Errors reach the UI through `userMessage(e, audience)`: agents get the OData code, customers a
  plain sentence; bodies are never logged.
- HTML from Dataverse (notes, emails, articles) passes `sanitizeHtml` before rendering.
- Contact and account forms (`customers/forms.tsx`, 2026-10-24): one rule each for mobile, phone (several numbers allowed,
  separated by / , or &) and email, applied by the readers and mirrored as HTML `pattern`s; a stored value that predates a rule
  does not block an edit while it is left unchanged (`keep_<field>`). A refused submit carries every value back in the query
  (`carry` / `contactFromQuery` / `accountFromQuery`) with the failing fields in `bad`. A city must belong to the chosen state.
- Lookups cleared in a form are sent as `"<nav>@odata.bind": null` on update (contacts, accounts and cases), which clears them
  in Dataverse; creates leave empty lookups out.
- The case head (`getCaseParties`, one expanded read) shows a contact customer's account, a callable number, and the case's
  *Serial key* or else the account's licence key. *Incident ID* (`k7_incidentid`) is on Details, in Edit details, on the new
  case form and in both searches; "-" reads as empty. A status reason the CRM no longer labels reads "Unknown status".
- *OS version* (2026-11-18) is the case's `new_linuxosversion` (the Hub labels it "Linux( O.S & Version)"; 100 characters, used for
  any OS, e.g. "win8", "Ubuntu OS"): on Details, in Edit details and on both new case forms (the customer's reads *Operating system*).
  No schema change: production has the same column.
- Field security (2026-11-26, testers' note: the Bug ID not saved in *Incident ID*): Dynamics secures some columns for chosen
  field security profiles. On UAT: the case's `k7_incidentid`, `k7_module`, `k7_submodule` (profile *Level 2 Users*, one member)
  and `k7_productversion` (*Level 1 users* and *Level 2 Users*), and the RFE's and defect's `k7_yodizid` (System Administrators
  only; Level 1/2 read it). An agent outside them reads those columns empty and Dynamics refuses the whole write that carries one
  (`0x8004f502` create, `0x8004f507` update). `src/lib/support/field-security.ts` reads the agent's rights
  (`systemusers(<id>)/RetrievePrincipalAttributePrivileges()`, five minutes; the secured columns from metadata, an hour): the case
  sheet's Edit details, the new case form and the RFE forms show a column the agent may not set switched off with a hint, Details
  names the columns hidden from them, and a disabled field is not posted, so an edit never reads it as cleared (the RFE save had sent
  an unchanged YODIZ id every time). If the rights cannot be read, nothing is locked and `writeAroundSecured` sends a refused write
  again without the entity's secured columns; the flash names what was not saved, the product desk's log says *left out*. A
  customer's *Product version* the service user may not set goes into the description instead. Who should hold which profile is
  the support lead's call (production has the same columns); the portal changes nothing in Dynamics.
- State and City (2026-11-26, testers' note: not filtered by letter) on the contact and account forms are type-to-filter fields
  (`FilterSelect`, Field *Type to filter*, SupportParts S33): typing narrows the list to the entries containing the text. UAT carries
  most cities twice (its own 2,091 next to the 2,202 the seed copied from production, the same names); the field offers each name once
  (the newest record, or the one the record already has) and the server still accepts either.
- Email from the case sheet (2026-11-18, testers' notes of 29-10): the composer (`EmailComposer.client.tsx`) posts the formatted
  body as `html` and its words as `text`; the server keeps only what `cleanEmailHtml` (`src/lib/support/email-html.ts`) allows
  (paragraphs and line divs, bold, italic, underline, strike, lists, links to http(s) and mailto styled in Outlook's blue, and
  colour, size and font re-written from checked values into spans), links every bare web or email address, and wraps it in Arial
  14px. Without JavaScript the textarea's text becomes paragraphs with the same links. Attachments are `activitymimeattachments`
  created on the email before `SendEmail`: up to 10 files, 15 MB in all (`src/lib/support/limits.ts`), refused when their extension
  is in the organisation's `blockedattachments` (read with the agent's token, an hour's cache); a refused attachment deletes the
  draft again. Server actions take 16 MB and `proxyClientMaxBodySize` matches it, because `src/proxy.ts` runs on `/support` and
  Next buffers a proxied body only to 10 MB by default. The timeline shows the email's text, links and attachments; colour, size
  and font stay in the email (the portal's `sanitizeHtml` drops styles).
- Email templates (2026-11-27, TR-25): *Email the customer* opens with a *Template* field listing the templates Dynamics keeps for cases,
  then the general ones (the Hub's *Insert template* list, read as the agent so personal templates come too, `src/lib/support/templates.ts`).
  *Use template* asks Dynamics to fill it for the case (`InstantiateTemplate`: customer, case title and number, owner…; it creates
  nothing) and replaces the subject and the message; *Undo* puts back what was there. The body is made fit for the composer
  (`templateToComposer` in `email-html.ts`): the head goes, a table becomes its rows as lines, images go, white text whose coloured cell is
  gone loses its colour, and the rest passes the same allowlist; the line under the picker says what was left out. Templates are written
  in Dynamics (Settings → Templates → Email templates); their attachments do not come along.
- Case summary (2026-11-27, TR-24): the timeline opens with *Case summary*. *Summarise the case* asks Dynamics' Copilot, as the agent,
  for the summary the Hub's case form shows (`msdyn_CustomApiCustomerServiceCaseSummary`: title, description, product, notes and
  emails; switched on in this CRM since 2024-01-16); it takes about ten seconds. The latest summary per case is kept in Payload
  (`support-case-summaries`, `src/lib/support/summary.ts`) for every agent who opens the case, with who asked and when; a note, email or
  activity newer than it marks it *moved on since* (the summary's own note does not). *Save as a note* writes it as an internal note
  "Case summary (Copilot)". Asking marks the case *Copilot engaged* (`msdyn_copilotengaged`, set by SYSTEM), as using the summary in the
  Hub does, so the case's modified time moves. Production's Copilot setting, and whether agents without an admin role may call it, are
  to confirm at go-live (`11` item 29d).
- Merge (2026-11-18): *Merge into another case* on an active case calls the platform's `Merge` message (`mergeCase`; `UpdateContent`
  is required and ignored for cases, `PerformParentingChecks` false). The subordinate closes as Merged (state 2, status 2000) with
  `masterid` set, and its notes, emails, activities and child cases move to the target. It cannot be undone, so the panel picks
  nothing by default, needs the tick, and asks when a listed case and a typed number are both given. Only active cases on both
  sides. A merged case shows *Merged into* and a *Merged* panel in place of *Reopen*. A customer opening a merged case's number
  is sent to the surviving case when it is theirs and visible (`customerMergedInto`, up to three merges deep), with a flash.

## 4c. The manager view (built 2026-10-13)
Who: agents holding one of the configured Dynamics security roles (defaults: System Administrator, K7 - System Admin, CSR Manager,
Customer Service Manager, Service Manager) or listed by email on the KPI page; development sign-ins pass. `requireManager()` in
`src/lib/support/session.ts` gates every page; the Manage tab appears only for them. Roles are the one per-user list that is memoised
(ten minutes), because every workspace page asks for them.

What it measures. Dataverse's own SLA columns on the case read "In Progress" on every row of this org and its KPI instances cover a
fraction of cases, so the portal computes compliance itself (`src/lib/support/sla.ts`, pure and unit-tested in
`tests/int/support-sla.int.spec.ts`): working minutes between timestamps under the desk's shifts (since 2026-11-27: the union of
the configured shifts, an overnight shift running into the next morning; one shift 09:00–18:00 IST Mon–Sat by default), a target per case from the most specific matching row of the targets matrix (vertical > priority > origin; defaults
mirror the CRM's VOICE/EMAIL SLAs at 240 minutes and the "<2 h Consumer" view), "at risk" from a configurable share of the target,
paused while In Progress-Customer, Dataverse on-hold minutes subtracted. Resolution ends at the `incidentresolution` of the period
(else the resolved case's modifiedon); first response is the earliest outgoing email or desk note (notes starting `Portal:` are the
customer's), phone cases counting as answered on the call when that option is on. The CRM's KPI instance, where one exists, is shown
beside the portal reading as evidence. Raw rows are read once per period and memoised 90 seconds across managers
(`src/lib/support/metrics.ts`); readings are recomputed per request, so a changed target applies at once.

Where it is stored. Settings live in the Payload global `support-settings` (`src/collections/support/SupportSettings.ts`, edited from
the KPI page through the local API; raw form at /admin), the sweep log in the collection `support-sla-events`. Nothing is written to
Dynamics by configuration.

Five clocks (since 2026-11-27; `src/lib/support/clocks.ts`, `metrics.ts`): first response and resolution as above; **follow-up
reply**, from a customer's email or portal reply on a case already answered to the next answer (an email sent from the case or a
reply posted to the portal; the CRM's automatic mail, recognised by the subject prefixes on the KPI page, never counts, and since then
it no longer counts as a first response either); **pick-up**, while a case sits in a bin (owned by a shared account such as Support #,
a team or nobody), from when it landed (the watch, else its queue item, else its creation) to an engineer owning it; **Lab sample**,
from the case moving to In Progress-Lab to the case being resolved (moving it back to support does not stop it). Each has its own
column in the targets matrix (defaults 30, 5 and 180 working minutes, from the desk's request of 2026-11-26) and a KPI card (Reply SLA,
Pick-up SLA, Lab SLA). Pick-up and Lab runs are recorded by the watch (`support-clock-runs`), so their cards count from the day the watch
was switched on.

The at-risk board shows every case with a clock at risk or past target, a meter per running clock, and offers reassign, remind and queue
on the spot (as the signed-in manager), *Check now* (one watch pass) and the CSAT pass. The fixed prevention rules (stale, waiting,
nudge, unowned, escalate) were removed on 2026-11-27: who is told what is now the notifications of §4g, on the targets alone. The sweep
endpoint runs only the CSAT pass (§4d); `support-sla-events` keeps the old rules' history.

Known UAT artefacts (not bugs): the seed resolved every case on 12-10-2026, so resolution times in UAT read as the gap between the
real creation date and the seed date (almost everything "late"); the seed's notes carry its author, so "touches" credit the seed
user; the first-response proxy needs the emails and notes the seed copied. Production reads will be truthful.

## 4d. Customer satisfaction (built 2026-10-14)
One question on a resolved case, answered 1 to 5 with an optional line. The CRM has no satisfaction field and production is read-only, so
everything lives in Payload: `support-csat` (one row per case: the invitation, the score, the follow-up; case facts copied in at the time so
the report never goes back to Dataverse) and `support-care-flags` (a manager's "handle with care" flag on an account or contact). The
pure model is `src/lib/support/csat-model.ts` (tested in `tests/int/support-csat.int.spec.ts`), the server side `src/lib/support/csat.ts`.

How a rating arrives. (1) The customer rates a closed case on its page or from the "Rate us" tag on the closed list. (2) The emailed
survey: `inviteSurvey` creates the row and mails five links, one per score, to `/support/csat/<token>`; the token is an HMAC of
`AUTH_SECRET` carrying the case id, number and email and expires after `surveyDays`. It goes out when an agent resolves a case in the
workspace (`inviteOnResolve`) and from the sweep for the period's resolved cases that `inviteMode` allows ("portal" = raised through the
portal, "all" = any case with an email; default "portal" because UAT's seeded cases carry real addresses), with one reminder after
`reminderAfterHours`. Mail reaches customers only through `SMTP_URL`; otherwise the invitation is logged. (3) An agent records a score the
customer gave on the phone from the case's Customer satisfaction panel (source "agent").

Low scores. A score at or below `unhappyAtOrBelow` (2) opens a follow-up (`pending`), emails the managers (`sweep.managerEmails`) when
`notifyManagersOnLow` is on, and leaves an internal note on the case through the guarded client. The follow-up queue on
`/manage/csat#follow-ups` (and the top of the overview) lists them, overdue first against `followUpMinutes` of business hours: a manager
takes one ("I will call them" → `in-progress`) and closes it with what was agreed (optionally as an internal note on the case); the agent
can close it from the case too. A later higher score never closes an open follow-up; a later low score after a closed one reopens it.

The care band. `careFrom` reads the customer's latest `careRecent` ratings inside `careWindowDays` plus any active flag: a flag wins;
an open follow-up or a low last score is **handle with care** (signal); a low score among the recent few, or an average under
`satisfiedFrom`, is **watch** (solid); otherwise a happy customer. The band is keyed on the case's customer (the account for B2B, so
every contact of the account shares it) and also matches the rater's contact. Agents see it beside the customer on the case head (with a
one-line reason under the head), as a mark before the customer in every saved view and on the home page's list, and on the contact or
account page with the history; managers set or clear the flag there (`customers/care-actions.ts`). The design language allows no second
hue, so the three bands read by word and weight: signal, solid ink, outlined.

The numbers. `loadDesk` attaches the period's rows (answered in it, or sent in it and unanswered) and every open follow-up; `summarise`
gives CSAT (share at or above `satisfiedFrom`), the mean, the response rate (answered invitations over invitations), the distribution and
the follow-up compliance. Five KPI cards (`csat`, `csat-average`, `csat-response-rate`, `csat-unhappy`, `csat-followup`) join the overview;
engineer cards, the ledger and the engineer page carry CSAT, average and low ratings, credited to the case's owner at the time of the
rating; the composite gives CSAT 20% when the engineer has responses. `/manage/csat` is the report, with `export.csv`. Settings are the
`csat` group of `support-settings`, edited on the KPI page.

Verified on UAT the same day with the development sign-in: a phone rating of 2 recorded on CS-01192-C6G7 (internal note written to the
case, "Handle with care" beside the customer, the rating in the timeline), the follow-up taken and closed from the queue, the CSAT
page's cards, distribution, breakdown and ledger. Survey mail was logged, not sent (no `SMTP_URL`).

## 4e. Why customers are unhappy (built 2026-10-14)
Management asked for a way to see the recent unhappy customers and whether it is the product, product support or something else they
are unhappy about. A low score now carries a **reason** from a fixed list of sixteen in four areas (`REASONS` in
`src/lib/support/csat-model.ts`): the product (defect, slows the computer, missed threat or false positive, install or update, missing
feature, compatibility), product support (slow to respond, took too long, not resolved, had to repeat, communication or attitude,
engineer lacked the answer), licensing and sales (activation, renewal or billing or refund, pricing) and other. Three places set it:
the customer's optional pick on the survey (the emailed page and the closed case on the portal, stored as `customerReason`), the agent
recording a phone rating, and the manager who closes the follow-up (required, on `/manage/csat` and on the case), stored as `reason`
with who and when. The desk's call wins over the customer's pick (`causeOf`); a manager can also classify or clear any low score from
the ledger on `/manage/unhappy`. The low-score mail to managers and the internal note on the case carry the customer's pick.

`/support/workspace/manage/unhappy` is the report, on the same period switch as the rest of the manager view: low scores and their share
of responses against the previous period; the split by area; the reasons ranked with the previous period beside; products folded to
their family (`productFamily`, "Total Security - 5U3Y" → Total Security) with responses, low count and share, CSAT and an area stack;
day by day (7-day periods) or week by week; the customers who rated low more than once inside the care window, whatever the period;
and the ledger of every low score (customer with care mark, case, product, score, comment, the cause tag with an inline classify form,
engineer, when, the call back and its outcome) with a CSV. Every area, reason, product and stack segment links into the filtered ledger.
The engineer page adds "low ratings laid at support", so an engineer is not marked down for a defect; the overview's CSAT block carries
the area split with a link. Pure functions (`areaCounts`, `causeLines`, `productLines`, `repeatCustomers`, `causeBuckets`) are tested
in `tests/int/support-csat.int.spec.ts`. Parts S22–S24 in `design-system/components/SupportParts/README.md`.

## 4f. The product desk, phase A (built 2026-10-14)
The loop between the desk and product (design: `10-product-desk.md`; this is what phase A built). An agent raises an **item** from a case
(action panel *Escalate to product*: kind, title, hand-off, severity, impact, evidence, and whether the case stays open with product or
was resolved with a workaround); first the panel asks *"Is it one of these?"* and offers open items on the same product family to **link**
instead. Items are the bridge record in Payload (`product-items`, with `product-item-cases`, `product-item-events`, `product-evidence`,
`product-mirror` and the global `product-settings`, group "Product desk" in /admin); the pure model (`src/lib/support/product-model.ts`:
states, who may move what, the clocks, the mirror operations) is tested in `tests/int/support-product.int.spec.ts`; the server side is
`product.ts`, the outbox `product-mirror.ts`, the tracker port and the link-only adapter `src/lib/support/tracker/`.

States: raised → tracked → fixed → released → closed, with needs-info (ball with the desk) and declined; `withOf(state, team)` says whose
turn it is. **Principal support** (agents with a configured Dynamics role, a listed email, or managers when the setting allows; the development
sign-in passes; `requirePrincipal()`) triages on `/support/product`: accept (team, priority P1–P4, a typed tracker key such as BG-3301, the
product owner's email), ask the desk, decline with a reason, record fixed and released (version or VDB version, a release line, optionally
shown to customers), re-route, re-prioritise, close, reopen. The desk answers questions, tells the customer when something shipped (posts the
release line as a portal reply) and closes, from the case band, the item page or `/support/workspace/product`. Every move writes an event into
the thread; both desks see it, customers never.

The CRM mirror (`10-product-desk.md` §6) writes only what agents write today and runs **as the acting agent** through the guarded client:
at raise, an internal note `Product desk: PD-0001 raised (defect)` and the status reason to **In Progress-Principle Support** (when the case is
kept open); at accept for the Lab, **In Progress-Lab**; on a question, a note and a **task** for the support owner; at released or declined,
back to **In Progress-Support**, only if the case still sits in a loop status. Every write is recorded in `product-mirror` (done, skipped,
pending, failed) and summarised as a system entry in the thread; `mirror.enabled` in the settings (default off) decides whether anything is
sent at all; a refused or failed write never blocks the product side and can be retried from the item. Clocks (§7 of the design): the triage
target and the update cadence per priority on the desk's business hours, shown as meters on the inbox and the item.

**Merged with the RFEs the same day** (Navin: "shouldn't RFEs and product be merged?"): one workspace tab, *Product desk*; the CRM's RFE and
defect lists are two views of `/support/workspace/product`; the case sheet's *Convert to RFE* form is gone (an enhancement item is the way) and its
Related tab lists product items first, then the CRM rows read-only. The CRM rows moved from phase B into phase A: with `mirror.createCrmRows` on
(default), raising an enhancement creates the `k7_rfe` row (Customer RFE, received from Customer, Open, linked to the case, product, account,
vertical) and raising a defect or detection creates the `k7_defect` row (In Progress - Support, priority from P1–P4 as Critical/High/Medium/Low,
linked to the case and the customer), as the agent; the item stores the row's id and number (`crmRef`, shown on the item and in the desk's lists).
Accept, fixed, released, declined, reopen, a priority change and a tracker key then update the row: RFE Open → In-Progress - Accepted → Closed /
Closed – Rejected; defect In Progress - Support → Threat Lab or R&D → Closed – Engineering → Closed; the tracker key goes to `k7_yodizid`.
`crmRowOpsFor` in the model is tested; `createDefect`/`updateDefect` join `rfe.ts`. A case that already has an item can raise another
(*Raise another item from this case* under the Product panel).

Merge verified on UAT the same evening, rows on: PD-0002 (enhancement) raised from CS-01194-B4N9 created **RF0071** (Customer RFE, received from
Customer, Open, linked to the case and the product); accepted with tracker key US-4001 → the row read In-Progress - Accepted with the YODIZ id;
declined as works-as-designed → Closed – Rejected, the case back to In Progress-Support. PD-0003 (defect, severity blocks) created **DF0041**
(In Progress - Support, High, linked to the case, customer Portal Test, incident number filled); accepted for the Lab at P1 with BG-7001 → the
row read In Progress – Threat Lab, Critical, BG-7001, and the case moved to In Progress-Lab. The old `/support/workspace/rfe` list redirected to
the desk's CRM view, where both rows appear with their status tags. Note for anyone driving the portal with browser automation in dev mode: the
first form submit on a freshly compiled page is sometimes swallowed before hydration; the server log shows no POST, a second click goes through.

Verified on UAT on 2026-10-14 with the development sign-in, mirror on: PD-0001 raised from the test case CS-01194-B4N9 (status reason moved to
In Progress-Principle Support, the note in the timeline, the band under the head); accepted for engineering at P1 with tracker key BG-9001;
a question asked (a task and a note on the case, the band went signal) and answered from the case page; marked fixed in 17.1.0423 and
released in 17.1 with a release line shown to customers (the case went back to In Progress-Support); *Tell the customer* from the case band
posted the release line as a portal reply and marked the case told; the item closed from `/support/workspace/product`. Every mirror write
read "done" in the thread. Mail went to the server log (no `SMTP_URL`). PD-0001 and those notes stay in UAT and Payload as test data. Not in phase A: the Yodiz adapter,
`k7_rfe`/`k7_defect` rows and `k7_yodizid`, the sweep's outbox drain, the manager numbers and the `with-product` SLA state, the customer's
hint, the sample script, the engineering door (phases B and C of the design).

## 4g. Notifications (built 2026-11-27)
What the workspace tells people, on the partner portal's pattern (`src/lib/support/notify.ts`, `notify-model.ts`): one bell row per
person in `support-notifications`, and by the entry's delivery an email at once or in the digest at the end of the shift, through
`SMTP_URL` and `SUPPORT_MAIL_ALLOWLIST`. Without `SMTP_URL` the bell works and each row records why no email went. Agents see
*Notifications* with the unread count in the header (S35) and `/support/workspace/notifications`; opening a row marks it read.

What notifies. Only the configured targets and important case events, nothing ad hoc:
- **SLA clocks**: each of the five clocks (§4c) at risk and past target, told once per run of the clock (a new follow-up or a new
  landing in the bin is a new run). A case first seen already past target is not told: the watch does not replay the desk's past.
- **KPI targets**: at the end of the day's last shift, the desk's cards off target over the KPI period (managers); at the end of each
  shift, each member's own figures off target (Resolution, Response, Reply SLA, the medians, FCR, CSAT).
- **Case events**: assigned to you (in the portal or in Dynamics; not when the engineer took it themselves), the customer wrote (an
  email or a portal reply; a burst within half an hour is one), escalated to an internal team (In Progress-Lab or Principal Support,
  or escalated to product), a low rating, an unhappy customer past the follow-up target.

Who. Each entry's audiences and delivery are set on `/support/workspace/manage/notifications`: the case owner, the engineers on shift
(members of the shifts working at the time, or opening next), the managers (a list of work emails on that page; other addresses get the
email only). A case in a bin has no owner, so what would go to its owner goes to the engineers on shift. Whoever made a change is not
told about it: the portal knows the actor, the watch reads it from the case's audit (Dynamics' own accounts such as K7 Computing touch a
case after an assignment, so "modified by" is not the person).

The watch (`src/lib/support/watch.ts`, decisions pure in `watch-model.ts`, memory in `support-case-watch` and `support-clock-runs`).
`POST /api/support/notify/watch` with `Authorization: Bearer $CRON_SECRET` every minute, as the service identity; *Check now* on the
at-risk board runs the same pass as the manager. It reads the live desk (about 1.5 s for 221 active cases on UAT), compares each case
with what it saw last, tells, and at a shift's end sends the KPI reports, the digest and clears read rows past the retention. It writes
only Payload rows and mail, never Dynamics. Changes made in the portal are told at once (`case-notify.ts`) and the watch's later sight of
the same change is deduplicated.

Verified 2026-11-27 on a local instance against UAT, with the watch called every minute: CS-01195-B0Q3 moved to In Progress-Lab
(06:55:19Z) and to the K7 Level2 team (06:55:24Z), a customer-style portal note added (06:55:30Z): the next pass told the escalation and
the customer's message, the pick-up clock went at risk at 06:59:54Z and past target at 07:00:56Z, each once, to the shift member and
manager set for the test; reassigned to Faridha Banu (07:03:17Z) told her once (the watch's own sight deduplicated) and recorded an 8-minute
pick-up run; status back to Open (07:03:19Z), the note deleted, the test rows removed from Payload. Unit tests:
`tests/int/support-notify.int.spec.ts`, shifts in `support-sla.int.spec.ts`.

Verified again in Chrome the same day, every notification end to end (local probe instance for the screens, the testers' server's
watch doing the telling, a temporary target row Pro32 · Low · Email with targets of 3, 6, 3, 3 and 4 minutes so only the test case
matched; SRN # as a second manager and Channel Support as an assignee, since nobody is told of their own action). CS-01225-H8W2 created on
TEST TR06 (07:46:24Z): first response past target (07:49:38Z), resolution at risk (07:51:46Z) and past target (07:52:47Z); agent reply
(07:53:17Z), the customer's portal reply (07:54:35Z) told at once and not again by the watch, follow-up at risk (07:56:53Z) and past
target (07:57:54Z); to the K7 Level2 team (07:58:19Z) and In Progress-Lab (07:58:33Z): the escalation to SRN # only, pick-up past target
(08:02:00Z), Lab at risk (08:02:00Z) and past target (08:03:02Z); assigned to Channel Support (08:03:22Z) and told; the pick-up run
(5 of 3 min) recorded; the Day shift's end moved to 13:37 IST: the desk report to both managers (08:07:08Z) and, once the case was
resolved (08:07:55Z, Lab run 8 of 4 min), the probe user's own report (08:08:10Z); a rating of 1 recorded (08:07:57Z): the low rating to
SRN #; a 13:41–13:44 test shift: the shift's own report (08:14:21Z). The bell, the notifications page, the at-risk board's list and the
Pick-up and Lab cards (0 %, n = 1) showed each. Afterwards the settings were put back through the same pages and the test rows, runs and
rating removed from Payload; CS-01225-H8W2 stays in UAT, Closed-Remote, with its three notes.

## 4h. Live chat (built 2026-12-02)
The design and the account as found are `14-live-chat.md`; decisions D-L0…D-L2 there (build, not the marketplace connector; a chat
becomes a CRM record only on a named case or by an agent; support groups only). Configuration is the environment (`.env.example`,
`LIVECHAT_*`): without `LIVECHAT_LICENSE` or `LIVECHAT_ORGANIZATION_ID` there is no button, no Chats tab and the webhook answers 404.
- **The chat button** (`LiveChat.client.tsx`, SupportParts S38) for a signed-in customer in the help centre, on *My cases* and on an
  open case. LiveChat's v2 loader runs only on the click (no request to LiveChat before it, checked in Chrome), so the portal sets no
  chat cookies on a visit that does not ask for chat. The chat starts in Technical Support, or Enterprise Support for an enterprise
  contact (`groupFor`), with the customer's name, email and the **hint** as session variables: `k7_contact`, `k7_account`, `k7_case`
  (on a case page), `k7_exp` (12 hours) and `k7_sig`, an HMAC-SHA256 with `LIVECHAT_SIGNING_SECRET` or a key derived from
  `AUTH_SECRET` (`livechat-model.ts`). A changed value, a forged contact or an expired hint reads as unverified.
- **The webhook** `POST /api/support/livechat/webhook` (registered for `chat_deactivated` with `LIVECHAT_WEBHOOK_SECRET` as its
  secret_key, compared in constant time) writes a `pending` row in the Payload collection `support-chats`, one per thread (a repeated
  delivery finds it), answers at once and reads the chat after the response (`after()`): `get_chat` and `get_customer` with the
  personal access token (two metered calls per chat). Routing (`routeChat`): a chat outside `LIVECHAT_SUPPORT_GROUPS`, without a
  message, or in which the customer wrote nothing (the account's automatic greeting is the agent's; added 2026-12-02 after the
  trial's greeting put empty chats in the inbox, checked on TP7FLD38HT) is `ignored` and keeps no content; a verified hint naming a case that `getCustomerCase` confirms is the customer's puts
  the transcript on it as the service identity (`attached`, note subject `Chat with K7 Support · date · thread`, customer-visible,
  written once per thread); everything else goes to the inbox with the contact from the hint or matched by email
  (`findContactByEmail`) and the first case number the chat mentions as a suggestion. Messages LiveChat marks for agents only are kept
  apart (`agentNotes`) and never reach a case.
- **The drain** `POST /api/support/livechat/drain` (cron secret) retries `pending` and `failed` rows, at most five attempts each;
  `scripts/support-watch.sh` calls it every minute with the watch.
- **The inbox** `/support/workspace/chats` (SupportParts S39, the *Chats* tab with a count while chats wait): per chat the customer,
  the matched contact (or *Create the contact*, which returns here), the pre-chat answers and the transcript; *Put on case* (a note as
  the agent), *File a case* (origin Chat 696720000, the contact as customer, the transcript as description; the case sheet says so) and
  *Set aside* (nothing written to Dynamics). An agent-attached transcript is customer-visible only when the chat's contact is the
  case's customer or primary contact (`transcriptVisibleOnCase`); otherwise it is an internal note `Chat transcript (internal) · …`,
  so a mistyped case number never shows one customer another person's chat.
- **The customer's case** shows `Chat with K7 Support` notes in the conversation as *K7 Support* (`timeline.ts`).
- Tests: `tests/int/support-livechat.int.spec.ts` (hint, webhook, chat facts from v3.6-shaped payloads, routing, visibility).
- Verified 2026-12-02 on 127.0.0.1:3100 (dev server) against UAT with a local stand-in for LiveChat's API (`LIVECHAT_API_URL`):
  - Webhooks for seven chats: wrong secret 401, another action ignored, a repeated delivery read once.
  - A verified chat put on CS-01211-N8N4 by itself (note `204325d3-…`, 09:00:38Z).
  - A renewal-group chat ignored. An unknown chat failed, retried by the drain and stopped at five attempts.
  - Inbox actions:
    - CS-01226-J2M1 filed from a chat (14:33 IST).
    - A stranger's chat put on CS-01211-N8N4 as an internal note.
    - The customer's own chat put there visibly.
    - A chat set aside.
  - Signed in as Portal Test: only that customer's two chats in the conversation, no agents-only line.
  - The button: no LiveChat request before the click; on the click `tracking.js` and the configuration with `group_id=3`; with the
    made-up licence used for the test, the hint after 15 s.
  - Both themes; the inbox in a 390px frame.
  - The test rows in `support-chats` were deleted afterwards. The UAT notes and CS-01226-J2M1 stay as test data on Portal Test.
- **End to end on a real LiveChat licence (2026-12-02, 15:15–15:20 IST):** the development trial (a Text account made by Navin with
  Google, `navin.sylvester@k7computing.com`, 14 days; organisation `b1c45fd7-acb0-4e7a-8b32-b9ff6792eeed`, region `us-south1`) with a
  *Technical Support* team (group 1, Navin only, so the trial's AI agent in the default team never takes these chats), a read-only
  personal access token (*Chats* View, *Customers* View) and a `chat_deactivated` webhook made in Settings → API access → Webhooks (the
  form has no secret field: LiveChat generates the secret and shows it once). The webhook reached the local server through a quick
  tunnel to a relay that forwards only `POST /api/support/livechat/webhook` (every other path 404, so no page or sign-in door was
  public). Two chats:
  - **Portal Test, signed in.** The chat opened from CS-01211-N8N4 in the real widget (organisation id, group 1). The agent saw the name,
    the email, the team and *Started on …/CS-01211-N8N4*, and `get_customer` held `k7_contact`, `k7_account`, `k7_case`, `k7_exp`
    and `k7_sig`. Agent reply, customer reply, an internal note, then *Close chat*. The webhook arrived at 09:47:00Z, and the
    transcript went onto CS-01211-N8N4 by itself, visible to the customer without the note.
  - **The same person on a plain web page,** not signed in. LiveChat made a separate customer with no session variables, so the
    chat was unverified. It landed in the inbox with the contact matched by email and CS-01211-N8N4 suggested; *Put on case* made it
    visible on the case.

  What the real API showed:
  - The chat's customer in `get_chat` already carries `email` and `session_fields`, so `get_customer` is only called when they are
    missing.
  - Session variables come back as a list of one-key objects.
  - The thread's `access.group_ids` holds the team.
  - Accounts made as Text load the widget by `__lc.organizationId` (`LIVECHAT_ORGANIZATION_ID`) with `product_name: 'text'`, not a
    licence number.
- **The agent sidebar** (piece 2, built 2026-12-02 evening; SupportParts S40): `/support/livechat/sidebar`, a page in its own root
  layout (route group `(livechat)`, no site chrome, `g-paper`, the theme LiveChat's) for the agent app's Details column. Config:
  `LIVECHAT_CLIENT_ID` (an OAuth client of K7's LiveChat account, *Web app*, redirect URI the portal's origin, one scope: *My account*
  View, `accounts--my:ro`) and `LIVECHAT_ORGANIZATION_ID` (also for a licence account: the token check needs it). Without both, the
  page says it is not configured and the API answers 404. Code: `LiveChatSidebar.client.tsx`, `src/lib/support/livechat-sidebar.ts`,
  the pure parts in `livechat-model.ts` (`checkTokenInfo`, `signAgentPass` / `readAgentPass`, `routeChat`'s `link`).
  - **Frame.** `@livechat/agent-app-sdk` `createDetailsWidget()`: `customer_profile` (customer id, name, email, chat id, group; **no
    session variables**, so the server reads them with `get_chat`) and `change_theme`; `putMessage` for *Send the link*. Outside
    LiveChat the page says what it is. `next.config.ts` sends `frame-ancestors 'self' https://*.livechatinc.com https://*.livechat.com
    https://*.text.com` on `/support/livechat/*` (plus `http://localhost:*` and `http://127.0.0.1:*` outside production).
  - **Sign-in.** *Sign in with LiveChat* (`@livechat/accounts-sdk`, token flow): a silent hidden-frame try first, then a button that opens
    LiveChat's sign-in window inside the click (the SDK's own popup waits on `requestStorageAccess()` first and inside a frame never
    opened: seen the same day). `POST …/sidebar/session` checks the token with `GET accounts.livechat.com/v2/info` (this client id, K7's
    organisation) and `GET /v2/accounts/me` (email, name), and answers a **pass**: HMAC over account id, email, name and expiry (a key
    derived from `AUTH_SECRET`), at most eight hours and never longer than the LiveChat token. The frame keeps it in its session
    storage and sends it as `Authorization: Bearer`, not a cookie (a framed page on another site cannot count on its cookies).
  - **Shows** (`POST …/sidebar/chat`, one `get_chat` per chat, kept a minute): the match (*Verified portal customer* by the signed hint,
    *Matched by the chat's email*, or *No contact found*), the contact (name, email, mobile, organisation, vertical, *Portal account*,
    the care band with its reason), where the chat goes when it ends, and the contact's cases (open first, eight, each with *Put this
    chat on it* while open and *Send the link*), then *Another case* (by number) and *New case from this chat*. A chat outside the support
    groups shows nothing (D-L2).
  - **Writes nothing while the chat runs.** *Put this chat on it* records the choice on the thread's `support-chats` row (new state `open`,
    fields `linkedCaseId`, `linkedTicket`, `linkedByName`, `linkedByEmail`, `linkedAt`); *Take back* removes it. The webhook turns an
    `open` row `pending`, and `routeChat` sends a linked chat to its case before the customer's hint (`linked`), with the same visibility
    rule as the inbox and the note done by `<agent> (LiveChat sidebar)`. On an ended chat still in the inbox (an agent reading it in
    Archives) the transcript goes on at once. *New case from this chat* creates the case for the chat's contact (origin Chat, the
    description says it came from chat <id> and the transcript follows), assigns it to the agent's Dynamics user when one has the same
    email or, failing that, the one licensed user with the same name before the @ (`dynamicsUserFor`), and links the chat to it.
    Every Dynamics read and write is the service identity (the probe on UAT).
  - **Verified 2026-12-02, 19:38–19:44 IST** on 127.0.0.1:3100 against UAT and the development trial, with the sidebar framed by a local
    stand-in for the agent app (`scratchpad/lc-mock/agent-app/`, `localhost:3196`: the same postmessage library the SDK connects with,
    sending `customer_profile` and `change_theme` and showing what the sidebar puts in the reply box), because the trial cannot host it
    (below):
    - *Sign in with LiveChat* for real: LiveChat's window opened, saw Navin's session, closed; `/v2/info` and `/v2/accounts/me` checked
      on the server; the panel named *Navin Sylvester*.
    - Trial chat TP7EIWRFK6 (ended): *Verified portal customer*, Portal Test, *Watch* with its reason, eight of nine cases, *Transcript
      on CS-01211-N8N4*.
    - A live chat on the trial (TP7EIWSKAR, new thread TP7FK8AOOI, from the plain test page, so matched by email): *Put this chat on it*
      CS-01227-M2F9, the choice kept across a reload, *Take back* (row removed). *New case from this chat* opened **CS-01228-V4B5**
      assigned to Navin Sylvester; *Send the link* put `Your case CS-01228-V4B5: …/support/cases/CS-01228-V4B5` in the reply box. Agent
      reply in the Text inbox, *Close chat*: the webhook at 14:13:26Z, `TP7FK8AOOI attached: CS-01228-V4B5 (linked)`, the transcript on
      the case timeline as a customer-visible note.
    - Refusals: no pass, a forged pass, a made-up LiveChat token, link and case without a pass: all 401. Light theme at 300px.
  - **Not verified: the frame inside LiveChat's own agent app.** A Text account cannot open the Developer Console (platform.text.com/console
    sends it back to the Text app), and Text's settings make OAuth clients, personal access tokens and webhooks but no Agent App widgets.
    The widget needs a Developer Console app (*Agent App Widgets* block, placement *Details*, source URL the sidebar) on a LiveChat
    licence: K7's 6189501 at the pilot, or a LiveChat-product development licence if LiveChat will issue one.
- **The website's chat button** (2026-12-02, HomeLanding README): *Chat with us* in the landing page footer's top row
  (`HomeFooter`, `siteLauncher()` in `livechat.ts`, the same `LiveChatButton`), for anonymous visitors: no name, email or hint, so
  LiveChat's pre-chat form asks for them and the chat arrives unverified in the inbox. It starts in `LIVECHAT_GROUP_SITE`, else the
  consumer group (`14-live-chat.md` D-L4 is open). LiveChat loads only on the press. The homepage is static, so a change of the
  settings takes a rebuild.
- **On the testers' server** (`scripts/serve.sh`, from 2026-12-02 20:27 IST): the `LIVECHAT_*` settings in `.env` point at the
  development trial (organisation id, team 1 for every group, the read-only token), and `portal.test@example.com` is on
  `SUPPORT_MAIL_ALLOWLIST`, so the test customer's code shows on screen. On the trial:
  - Technical Support's pre-chat form (name and email, both required) is on.
  - Chats that match no routing rule go to Technical Support, not the AI agent's default team, so Text's chat page
    (`https://text.at/<organisation id>`) also lands in support.

  The webhook (`chat_deactivated`, made in Text's Settings → API access → Webhooks) points at the testers' tunnel,
  `<tunnel>/api/support/livechat/webhook`, and its secret is `LIVECHAT_WEBHOOK_SECRET` in `.env`. **Text webhooks cannot be
  edited, so a new tunnel means:**
  1. a new webhook, whose secret is shown once (copy it into `.env`);
  2. deleting the old one;
  3. `scripts/serve.sh down && up`, the same restart the new `AUTH_URL` needs.

  The development relay and its webhook were retired on 2026-12-02.
  Testers on the trial (2026-12-02, Member role, Technical Support team):
  - **Invited:** five Level 1 support engineers from UAT's support-role users, `@k7computing.com` only; no customer or personal
    address.
  - **Refused by LiveChat:** five more, because their addresses are already in another organisation (presumably K7's live
    LiveChat). A LiveChat login belongs to one organisation, so they pair with an invited colleague for the LiveChat side.
  - Verified 20:48 IST, before the tunnel was back (through the relay): *Chat with us* on `localhost:3000/` (no LiveChat request
    before the press) → the pre-chat form → a chat in Technical Support → closed → webhook 15:18:21Z → `TP7FKBUT6F inbox:
    contact matched`. The footer at 390px: the button under the tagline, no sideways scroll.
  - Verified 20:58 IST through the new tunnel `mines-via-lopez-stewart` (up 15:22Z; callback added in Entra, no AADSTS error):
    1. Portal Test signed in with the on-screen code.
    2. *Chat about CS-01228-V4B5*: the pre-chat form already filled in, *Start the chat*.
    3. A reply from the Text inbox, then *Close chat*.
    4. `TP7FKCX96I attached: CS-01228-V4B5`, verified. The customer sees it on the case as *K7 Support*, with the pre-chat answers.
- Not built yet: chat figures in the manager view (piece 4).

## 4b. Verified on 2026-10-13 (UAT, development sign-ins)
- Agent: workspace home, My Active Cases view (columns from the view's layoutxml, sort, search), a case sheet
  (timeline with emails and notes, details, related), one internal note added on the test case CS-431163-Y0L7,
  the new-case form's customer search, the global search, both dashboards (141 active cases, six charts),
  queues, customers (search, contact page, state → city picker), products, knowledge, RFEs.
- Customer: registration of `portal.test@example.com` ("Portal Test", contact created in UAT), the one-time
  code shown on the verify page, My cases (empty state, then one row), a case opened from the guided form
  (CS-01191-V8G2 and CS-01192-C6G7, origin Web, attribution in `adx_createdbyusername`; the second starts as Received), a reply (note `Portal: reply from
  customer`; the case moved from In Progress-Customer back to In Progress-Support), the profile page.
- Manager view (same day, later): overview, engineers (cards and table), one engineer, the SLA report with its breakdowns, the at-risk
  board with verdicts, a dry-run sweep from the board and through `POST /api/support/sla/sweep` (214 active cases evaluated, 232
  verdicts recorded in `support-sla-events`), the KPI settings form saved and reloaded. No live sweep was run against UAT.
- Agent actions clicked on the test case CS-01192-C6G7: email the customer (created as an outgoing email,
  Pending Send because UAT has no mailbox), status reason, assign, add to queue. The rest ran through
  `tests/int/support-uat.int.spec.ts` on a case it created (pick and release from the default queue, log a
  call, task, edit, RFE, resolve through CloseIncident, reopen, cancel): `SUPPORT_UAT_WRITE_TESTS=1 pnpm test:int`.
- Queue actions are bound, not unbound as `02-dataverse-integration.md` first said: `queues(id)/…AddToQueue`
  with `Target`, `queueitems(id)/…PickFromQueue` with `SystemUser` and `RemoveQueueItem`, `…ReleaseToQueue`.
  Assigning to one of the seven UAT agents without a security role fails with 403; the panel says so.
- Learnt on 2026-10-14: the saved case views filter on `casetypecode eq 1` (Case), and the portal's customer create sent no case type, so
  portal-raised cases were invisible in every agent view until an agent set the type; `createCustomerCase` now sends it. The two test
  cases from 13-10 were typed by hand.
- Two Dataverse rules learnt the hard way: a case whose customer is a contact must not carry that contact as
  `primarycontactid` (0x8004f865), and UAT's create automation sets a new case's status reason itself (the
  portal does not send one). Both are handled in `src/lib/support/cases.ts`; the agent's *New case* action
  (`workspace/cases/new/actions.ts`) sent the contact as its own primary contact until 2026-11-06 and failed on every contact case.
- The test contact and case are real rows in UAT; delete them from the Customer Service Hub when the demo
  no longer needs them (mass deletes stay the CRM owner's call).

## 5. What is not done
- **Live chat (§4h):** the sidebar inside LiveChat's own agent app (a Developer Console app with the *Agent App Widgets* block, which a
  Text account cannot make: on 6189501 at the pilot, or on a LiveChat-product development licence); a stable webhook address in place
  of the quick tunnel; the pilot on licence 6189501 with Technical Support; chat figures for managers (piece 4). Production needs the
  service identity (§B of `06-entra-setup.md`) like the customer side.
- **Tester round 1 (2026-10-24):** the fixes are built and verified (`13-tester-round-1.md`); what remains there are the decisions
  D-1…D-4 (with TR-13, which waits on D-4), TR-15 (a screenshot from the tester) and U-1.
- Product desk phases B and C (`10-product-desk.md` §10): the Yodiz adapter and status map, the CRM rows at raise and `k7_yodizid`, the
  outbox drain in the sweep and the auto-close, the manager cards and `/manage/product`, the `with-product` SLA state, the customer's hint,
  `k7-sample-submit.py` and the samples API, the engineering door, releases, the Zapier bridge. Phase A's mirror runs as the acting agent, so
  nothing needs the service identity yet.
- Entra admin consent for the agent app (needs a tenant admin); the service app registration and
  application user (§B); SMTP for the codes and notifications (`SMTP_URL`); the one-time-code
  attempt counter and send limiter are in memory (one server).
- Defect create, City/State/Region admin. (Email from the workspace exists with formatting and attachments; sending needs a synced
  mailbox, so on UAT it stays a draft.)
- Approved page designs in `designs/` (the portal was built straight on the design system).
- Production: `(Prod)` registrations, `DATAVERSE_URL` switch, read-only week, feature flags
  (`SUPPORT_PORTAL_WRITES` is read nowhere yet).
- Manager view: a scheduler for the CSAT sweep (nothing calls the endpoint yet, so emailed surveys and reminders only go out on a manual
  "CSAT pass, live"); per-status durations (the portal reads the audit only to name who changed a case, so "waiting on customer" pauses
  are coarse); reopen-by-customer signals, which the CRM does not record; the composite score weights are fixed in code (`engineerStats`).
- Notifications (§4g): a hosted scheduler for the watch (locally `scripts/serve.sh up` runs `scripts/support-watch.sh`); `SMTP_URL` for
  the emails; the shifts' members and the managers, which nobody has set yet (`11` item 29c); the customer has no bell (their emails are
  unchanged); the product desk's own emails (§4f) do not ring the bell yet.
- CSAT (§4d): `SMTP_URL` before any survey reaches a customer; a scheduler for the sweep; ratings stay in Payload (no CRM column) and
  one rating per case (a re-rating replaces it); the care band has no per-contact override on account cases; no survey on cancelled cases.
