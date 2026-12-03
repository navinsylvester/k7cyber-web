# Live chat: what K7 has in LiveChat today and what joining it to support takes

Study, 2026-12-02. Status: **pieces 1, 2 and 3 and the inbox built the same day** (`09-portal-guide.md` §4h). Pieces 1 and 3 ran end
to end on a real LiveChat development trial. Piece 2, the sidebar, ran against the trial's sign-in and chats, framed by a local
stand-in for the agent app: a Text account cannot host an Agent App widget (§2), so the frame inside LiveChat waits for a LiveChat
licence. Piece 4 waits. The facts below come from K7's LiveChat account (read in the agent app, signed in
as the account owner `support@`, changing nothing), from K7's public sites, from UAT Dynamics (read-only), and from the public LiveChat /
Text developer docs (sources in §9). Production Dynamics was not queried.

## 0. The short answer

K7 already runs LiveChat: **licence 6189501, Business plan, 9 seats, about 5,500 chats a month, around the clock**. It is not joined
to anything. No webhook, no transcript forwarding, no CRM app, no ticket form. Chats reach Dynamics only when an agent retypes them
by hand: in the fortnight 28 Sep–11 Oct, the CRM got **19 cases with origin Chat** while Technical Support handled **995 chats**.

Joining it to support is four pieces of work, each usable on its own:

| # | piece | what it gives | size (estimate) |
|---|---|---|---|
| 1 | **The widget on the portal**, loaded on click, carrying who the signed-in customer is | customers chat from `/support` and their case pages; the agent sees contact, account and case number without asking | 1–2 days |
| 2 | **An agent sidebar in LiveChat** served by the portal (Agent App SDK, Details section) | during the chat: the Dynamics contact, open cases, licences, care band, CSAT; *Add transcript to case* / *New case from chat* | 4–6 days |
| 3 | **A webhook on chat end** (`chat_deactivated`) for the support groups | every support chat lands as a portal record linked to its contact and case; unlinked ones wait in a workspace inbox | 3–4 days |
| 4 | **Chat reports in the manager view** (Reports API) | chat volume, first response, chat CSAT beside case KPIs on `/manage` | 2–3 days, later |

**Decided 2026-12-02 (Navin): a custom solution. Pieces 1–3 are built in the portal, in that order. The marketplace connector (§5) is
rejected.** It writes to Dynamics outside the portal's rules, with a client secret for a Dynamics application user held by a third party.

Blocking or deciding before the build: §7 (decisions) and §8 (account hygiene; **the LiveChat card payment was declined**).

## 1. The account as found (2026-12-02)

**Plan and seats.** Business plan for 9 agents, $8,532 a year, renews 18 Nov 2027 (annual). The billing page shows **"Your payment
was declined"** with *Update your billing details to keep chatting without interruption*. A banner says the visitor limit (1,000) is
reached: visitors above it do not see campaigns.

**People.** 9 active agents (2 admins, 1 owner = `support@`), about 15 suspended, 2 chatbots (both disabled). Agents use display
aliases ("John", "Smith", "Morgan"…), and chats are tagged with people's names (Saranya 3,275, Faridha 717, Radhika 440, Monika 293,
Imran 181 in Sep–Nov), more names than there are seats, so a LiveChat seat does not reliably say which person handled a chat.
LiveChat logins are `@k7computing.com`; Dynamics users are `@k7support.onmicrosoft.com`. Matched by local part on UAT: 4 of the 9 are
enabled Dynamics users (saranya.g, monikap, ranjeet.g, sajid.a), enterprisesupport is disabled, `support@` maps to the CRM
notification user, 3 have no Dynamics user (UAT has 66 enabled users; production's list may differ).

**Volume.** 16,549 chats from 1 Sep to 30 Nov 2026 (about 180 a day, weekends included); 1,219 in the last 7 days. Chat
satisfaction 83% (last 7 days). Chats by group (Sep–Nov; a transferred chat counts in both groups, so the sum exceeds the total):

| group (id) | chats | what it is |
|---|---|---|
| Technical Support (3) | 6,767 | consumer technical support; `support.k7computing.com/index.php` and the corporate pages route here |
| Team Retention (29) | 5,864 | renewals (the "Renewal Cart" rule) |
| Purchase and Renewal (1) | 5,041 | sales; the fallback for any page without a rule |
| Enterprise Support (25) | 97 | enterprise customers |
| K7 CyberSecurity (31) | 16 | `www.k7cybersecurity.com` (this site), 1 member |
| Blog (30) | 5 | |
| General (0), 24/7 (7), International Partners Support (19), Promotional Offer (21), Consumer Support (22), Testimonial (23), CS response (24), Virus Hunters (26), Pro32 Support (27), Ooreedo Escalation (28) | 0 | |

**What chats are about** (tags, Sep–Nov, 86% of chats tagged): Unresponsive 2,481 · Offline ticket 2,386 · Renewal 1,944 ·
Replied-offline ticket 1,305 · Technical Chat 1,002 · Payment Success 661 · Already paid 609 · Fresh 555 · General Queries 332 ·
Technical queries 257 · ESP 116 · Payment issue 89 · Infiniti Edition 78 · Enterprise security Request a Quote 28. About a hundred
older product tags (BSOD, activation, OTP…) are unused. In short: mostly consumer renewals and payments, then consumer technical
support. Enterprise chat is small.

**How chats arrive.** 26 URL routing rules (Automate → Routing rules); unmatched pages go to Purchase and Renewal. The pre-chat
form (group General) asks Name (optional), E-mail (required), Phone# (required) and a department (Purchase and Renewals / Technical
Support). It asks for no serial key, product or case number. The ticket form is off, so customers can start a chat when nobody is
online, and agents answer later (the *Offline ticket* / *Replied-offline ticket* tags). Email by HelpDesk, Messenger and Apple
Messages are off. The HelpDesk, ChatBot and KnowledgeBase apps are installed.

**Where the widget runs.** Trusted domains: **none**. Detected (38): www.k7computing.com, k7computing.com(.br), support.k7computing.com,
apps.k7computing.com, blog.k7computing.com, www.k7cybersecurity.com, qa-webui/dev-webui hosts, the k7homeui Azure sites (dev, qa,
prod), the VirusHunters domains, k7securitysolutions.com/.gr, localhost names, IP addresses, Google Translate proxies, and unrelated
third-party sites (an ERP host, extrabux.cn, web.whatsapp.com). `support.k7computing.com` (Vision Helpdesk) carries the 2019-era
snippet (`__lc.license = 6189501`, `tracking.js`, no group, no customer data).

**Integration state.** Webhooks: none. Transcript forwarding: empty. Personal access tokens: 2. One is broad (129 scopes, created
8 Jan 2025, named after an agent). The other is read-only "Agent Tracker" (accounts, 12 Nov 2024). Text's MCP server is offered
(`https://mcp.text.com/v2`). No Dynamics app is installed.

**The CRM side** (UAT holds production's cases created 28 Sep–11 Oct, verified against production at the seed): 1,120 cases in
that fortnight: Phone 754, Email 313, Chat 19, no origin 34. LiveChat in the same fortnight: 2,383 chats (Technical Support
995, Enterprise Support 12). `caseorigincode` 696720000 *Chat* and `k7_rfemode` 100000002 *Chat* already exist, so no schema
change is needed to mark a chat-born case.

## 2. Platform facts that shape the design

- **APIs** (v3.6 stable): Agent Chat (Web + RTM websocket), Customer Chat, Configuration, Reports, Global Accounts. Archives:
  `list_archives` (filters by group, tag, customer email, dates; 100 a page), `get_chat`, `get_thread_transcript` (plain text).
  **No API deletes a chat** (deletion is a mail to LiveChat support).
- **Webhooks**: `incoming_chat`, `chat_deactivated`, `thread_tagged`, `incoming_event`, `chat_transferred`… Registered either
  in a Developer Console app or with `register_webhook` (scope `webhooks.configuration:rw`). The payload carries the `secret_key` we
  set. No HMAC signature is documented, and retry behaviour is undocumented.
- **Auth**: PAT (Basic `account_id:PAT`, acts as the account that made it, scopes fixed at creation) or OAuth 2.1 (code flow,
  implicit, Sign in with LiveChat; **no client-credentials flow**). A Developer Console app can stay **private** to licence 6189501
  (Private installation); no Marketplace listing is needed.
- **Calls are metered.** Calls from a private app or a PAT count against the plan (webhooks included). Only published Marketplace
  apps call for free. The legacy plan states "1,000 free requests, then from $0.17 per 1,000". The platform pricing page says $0.27
  per 1,000 with no spending cap, or packages of 100k for $29.99 / 500k for $149.99 a month. Our load: support groups ≈ 2,300 chats a month ×
  ~3 calls ≈ 7,000 calls, **about $1–2 a month**. Cost is not the constraint, but there is no cap, so the code must not loop.
- **Widget**: snippet or `@livechat/widget-react` (props: `license`, `group`, `customerName`, `customerEmail`, `sessionVariables`,
  `visibility`); JS API `set_customer_name/email`, `set_session_variables`, events `ready`, `new_event`, `form_submitted`.
  `asyncInit` defers loading. Session variables are set in the browser: **an agent cannot trust them** unless we sign them (§3).
  LiveChat's verified identity (Custom Identity Provider) needs a token exchange through an agent OAuth token with `customers:own`, and
  every call counts toward usage.
- **Agent sidebar**: `@livechat/agent-app-sdk` `createDetailsWidget()`; the widget is our HTTPS page in an iframe, receives
  `customer_profile` (customer id, name, email, chat id, group, pre-chat answers; **not the session variables**, so the hint is read
  server-side with `get_chat`, checked in the SDK's types on 2026-12-02) and `change_theme`, and can `putMessage` into the reply box.
  The SDK talks to any parent that handshakes with it; its plain mode accepts only LiveChat's, Text's and HelpDesk's domains.
- **Text accounts** (sign-ups made in 2026 are Text, like the development trial): the agent app is `www.text.com/app`, and its
  settings make OAuth clients, personal access tokens and webhooks (Settings → API access). **The Developer Console does not open for
  them** (`platform.text.com/console` sends a Text account back to the Text app, 2026-12-02), so a Text account cannot make the
  *Agent App Widgets* block that installs a sidebar. A LiveChat-product licence (K7's 6189501) can.
- **Data region**: US (default) or EU, chosen at subscription, not movable; **no India region**. LiveChat's public region lookup
  (`api.livechatinc.com/global-mapper/lc_license_id/6189501/region`, the widget's first call) answers `us-south1` for 6189501. A
  made-up licence number gets the same answer, so this says "not EU" (the US default) rather than proving it.
- **CSP** (if the portal ever gets one): `*.livechatinc.com` plus `*.livechat-static.com`, `*.livechat-files.com`,
  `*.files-text.com`, `*.text.com`; the widget needs `'unsafe-inline'`/`'unsafe-eval'` without a nonce setup.

## 3. Piece 1: the widget on the portal

- A client component `LiveChatLauncher` in `src/components/support/`, mounted by `src/app/(portal)/layout.tsx` on customer pages
  only (never `/support/workspace`, `/support/product`). It renders a K7 *Chat with support* button (design system section 09) and
  loads LiveChat **only when clicked** (`asyncInit` / dynamic import of `@livechat/widget-react`). The widget sets `__lc_cid`,
  `__lc_cst` and visitor-tracking storage. Loading on demand keeps them out of a visit that never asks for chat, so the
  cookie decision holds: the portal shows no banner, and the chat cookies are set only at the visitor's own request (record the rows in
  the Cookiebot declaration and the policy's Section 4 under Functionality).
- Group: Technical Support (3) for consumer contacts, Enterprise Support (25) for account-linked enterprise customers. The rule lives
  in `support-settings` so a manager can change it.
- Signed-in customer: `customerName`, `customerEmail`, and session variables `k7_contact`, `k7_account`, `k7_case` (on a case page),
  `k7_exp`, `k7_sig` = HMAC-SHA256 over those with a server secret (`LIVECHAT_SIGNING_SECRET`). The browser sees nothing it did not
  already know. The sidebar (piece 2) verifies the signature server-side and shows *Verified portal customer*; without a valid
  signature it says *Unverified: pre-chat email only*. This gives a verified identity without LiveChat's identity provider and
  without metered calls.
- On a case page the launcher says *Chat about CS-…*, so the chat starts with the case number.
- Done when: a signed-in customer on `/support/cases/<ticket>` opens chat, the agent's sidebar shows the contact and the case as
  verified, a forged `k7_contact` shows as unverified, and no LiveChat request leaves a page where the button was not clicked.

## 4. Pieces 2 and 3: the agent sidebar and the chat record

**The sidebar** (`/support/livechat/sidebar`, a page in the portal app, framed by LiveChat; **built 2026-12-02**, `09` §4h, with
the changes against this plan marked *built:*):
- Authentication: the widget signs the agent in with *Sign in with LiveChat* (the private app's client id). The server checks the
  token with LiveChat's accounts service: licence 6189501, the account email on a list kept in `support-settings` (a LiveChat
  email ↔ Dynamics user map, needed because the domains differ, §1). It issues a short session for the iframe. No Entra sign-in
  happens inside the iframe. *Built:* the check is the client id and K7's organisation id (`/v2/info`), with no list: every account
  in K7's LiveChat organisation is K7 staff. The Dynamics user is found by the same email or by the one licensed user with the same
  name before the @, and is used only to assign a case opened from the sidebar. The session is a signed pass sent as a bearer header.
- Shows: the contact found by the verified `k7_contact`, else by the chat email (`findContactByEmail`, the same match the customer door
  uses), their account, licence / serial key, open cases, care band (`careFrom`), last CSAT. Every read goes through
  the existing `src/lib/support/` functions.
- Actions: *Add transcript to CS-…* (a note on the case, subject `Chat transcript <date>` so the customer side can show it on the
  case's conversation) and *New case from chat* (origin Chat 696720000, title from the agent, description = transcript, the contact
  as customer). *Insert case link* puts the case URL into the reply box (`putMessage`). *Built:* nothing is written while the chat
  runs, because a transcript taken mid-chat would be partial and a second one would follow at the end. *Put this chat on it* records
  the case on the thread's row, and the webhook puts the whole transcript there when the chat ends (before the customer's hint, with
  the inbox's visibility rule). *New case from this chat* opens the case at once (the description says the transcript follows) and
  links the chat to it. The link button is *Send the link*.

**The chat record** (webhook `chat_deactivated`, groups 3 and 25 only):
- `POST /api/support/livechat/webhook` checks `secret_key`, licence and group, and stores a row in a new Payload collection
  `support-chats`: chat id, thread id, group, agent, customer email, the verified `k7_*` variables, tags, rating, contact id, case id
  if known, transcript (fetched once with `get_thread_transcript`). The reply returns at once. Dynamics work happens in the sweep through
  an outbox, the pattern the product desk uses, so a slow CRM never loses a webhook. The webhook is idempotent on chat id and thread id.
- A chat with a verified case number adds its transcript to that case automatically. A chat without one is **not** turned into a case
  automatically (decision D-L1): it waits in *Chats without a case* on `/support/workspace` for an agent to attach or file it.
- The CSAT model can count a chat rating beside the case rating later (piece 4).

**Whose name is on the CRM write.** Only 4 of the 9 chat agents are Dynamics users, so the sidebar and the sweep write as the
**service identity** (the app registration and application user of `06-entra-setup.md` §B, listed in `09` §5 as not created) and
name the LiveChat agent in the note. On UAT the probe identity stands in, as for the customer door today.

**Development.** LiveChat has no sandbox, and licence 6189501 is live around the clock. A private installation is per licence (the docs describe
no per-agent install), so every agent there would see the sidebar. Develop on a separate LiveChat trial licence (a new account, so creating it is Navin's call), then
install the private app on 6189501 for a named pilot group.

## 5. The marketplace connector (rejected 2026-12-02: a custom solution is required)

*Microsoft Dynamics Cases* by Sikora Works (verified listing, 1 review): $79 a month per licence, 14-day trial. Contact tab (edit the
Dynamics contact), Cases tab (the contact's active cases, add the transcript to one or create a case from it), Search by email.
Scopes asked in LiveChat: view agents, chats, groups, edit settings. Text's own *Microsoft Dynamics* app saves contacts only, no
cases, and its *App tutorial* button only opens a marketplace search for "crm".

**Setup, from the vendor's tutorial** (sikoraworks.com/apps/microsoft-dynamics-cases, read 2026-12-02). It connects once, as a
Dynamics **application user** (client credentials), not as each agent:
1. Entra ID → App registrations → *Register an application* (e.g. "Microsoft Dynamics Cases for LiveChat").
2. API permissions → *Dynamics CRM* → `user_impersonation` → **Grant admin consent** (needs a tenant admin).
3. Note the Application (client) ID and the Directory (tenant) ID. Certificates & secrets → new client secret (the vendor suggests "Never"
   expiring; choose an expiry instead).
4. Power Platform admin centre → Environments → the environment → Settings → Users + permissions → Application users (the
   vendor's guide uses the older Advanced Settings → Security → Application Users) → new application user with that Application ID, roles *Common Data Service User* and *Customer Service Representative*.
5. LiveChat → Apps → Marketplace → *Microsoft Dynamics Cases* → Buy (owner or admin) → the app's settings: Organization URI
   (`https://k7crm.crm8.dynamics.com`), client ID, secret, tenant ID → *Save changes* → *Test connection* (needs at least one contact).
6. Agents then see it in Chats, Customers and Archives. It matches the chat email to a contact, edits or creates contacts, lists the
   contact's cases, creates a case from the transcript or adds the transcript to a case's timeline (the pre-chat answers included).

Every write shows in Dynamics as the application user, not as the agent who chatted. For a trial against UAT, use UAT's Organization URI
and an application user created in UAT.

It fits only part of piece 2, and against the portal it loses:
- A third party's service holds a standing client secret with Customer Service Representative rights on production Dynamics,
  and writes outside the portal's write guard, field-security handling and audit.
- It knows nothing of care flags, CSAT, SLA clocks or the product desk.
- It cannot verify a portal customer.
- It matches by email only. A chat's email is whatever the customer typed in the pre-chat form, and Dynamics often holds several contacts with one email
  (the portal's rule picks the newest active one; the vendor's rule is not documented).

It is the fallback if the build is not wanted, or a quick way to try the workflow on UAT for 14 days.

## 6. Order of work

1. Account hygiene (§8), which does not depend on the build.
2. ~~Piece 1 on the portal with the signed variables~~ built 2026-12-02.
3. ~~Webhook, `support-chats`, the inbox, the drain~~ built 2026-12-02 (the drain runs every minute with the watch, not in the
   sweep). The agent-attach visibility rule (`transcriptVisibleOnCase`) was added after the test showed a mistyped case number would
   show a stranger's chat to the case's customer.
4. ~~The development trial, token, webhook, real chats end to end~~ done 2026-12-02 (`09` §4h). The trial is a Text account
   (organisation id, not a licence number), which the code now accepts.
   Its token and webhook secret are kept outside the repo, and the webhook points at a temporary quick tunnel, which must be
   re-registered if the tunnel changes. The original plan for this step was: On it:
   - a private Developer Console app;
   - a personal access token with `chats--all:ro` and `customers:ro`, kept in `.env`;
   - the `chat_deactivated` webhook to the tunnel's `/api/support/livechat/webhook`;
   - its groups in `LIVECHAT_GROUP_*`.

   Then confirm `get_chat` and `get_customer` against the parser.
5. ~~Piece 2, the sidebar~~ built 2026-12-02 (`09` §4h) and run against the trial's sign-in and chats, framed by a local stand-in
   for the agent app. Its frame inside LiveChat is not verified: the trial is a Text account and cannot make the Developer Console
   app that installs a widget (§2). That needs a LiveChat licence: 6189501 in step 6, or a LiveChat-product development licence if
   LiveChat will give one (ask LiveChat support; Navin's call).
6. Pilot on licence 6189501 with the Technical Support group; then Enterprise Support. For the sidebar: a private Developer Console
   app on 6189501 with the *Agent App Widgets* block (placement *Details*, source URL `https://<portal>/support/livechat/sidebar`) and
   the *Authorization* block (JavaScript app, redirect URI the portal's origin, scope `accounts--my:ro`), `LIVECHAT_CLIENT_ID` and
   `LIVECHAT_ORGANIZATION_ID` set. A private install shows the widget to every agent on the licence.
7. Piece 4 when managers ask for it.

## 7. Decisions for the support lead

- **D-L0. Build or buy: decided 2026-12-02 (Navin): build.** The marketplace connector is not used.
- **Decided 2026-12-02 (Navin):**
  - D-L1 as recommended: the transcript goes to a case automatically when the chat names one; otherwise the chat waits in an inbox for
    an agent to attach or file.
  - D-L2 as recommended: support groups only, Technical Support (3) and Enterprise Support (25).
  - Development on a **separate LiveChat trial account**; licence 6189501 is untouched until the pilot.
- **D-L1. Which chats become CRM records?** Recommended: transcript to a case when the chat names one; otherwise a case only when the
  agent files it. Automatic cases for every support chat would add about 2,300 cases a month to a CRM that takes about 2,400. That
  would double the queues and skew SLA and KPI numbers.
- **D-L2. Scope.** Support groups only (Technical Support, Enterprise Support), or also renewals and sales (Team Retention, Purchase
  and Renewal; about 11,000 chats in Sep–Nov, which belong to sales, not to cases)?
- **D-L3. Pre-chat form.** Add *Serial key* (optional) and *Case number* (optional) for the Technical Support department, so chats
  from the old sites can be matched too.
- **D-L4. Chat on the new site.** The K7 CyberSecurity group has one member. Should `www.k7cybersecurity.com` route to Enterprise Support
  instead (one routing rule)? *Built 2026-12-02 on the development trial:* *Chat with us* in the landing page footer, starting in
  `LIVECHAT_GROUP_SITE`, which holds the answer to this question; it is unset there, so the chat starts in the consumer group.
- **D-L5. Data region** (US or EU) is fixed for the licence. Confirm it with the account owner, and that it suits the privacy policy.

## 8. Account hygiene found on the way (independent of the build)

- **Payment declined** on the subscription. LiveChat warns that chatting may be interrupted. The billing owner updates the card.
- **No trusted domains.** Any site can load the widget under licence 6189501, and unrelated third-party sites already do. Add the K7
  domains (k7computing.com, k7cybersecurity.com, k7virushunters.com/.in, virushunters.in, k7securitysolutions.com/.gr, the
  azurewebsites hosts in use) as trusted.
- **The 129-scope PAT** from Jan 2025 is a full-access credential tied to one person's account. Find its use, or revoke it.
- **Seat sharing** (§1: more names in tags than seats). This is worth checking against the plan's terms, and it matters for any per-agent report.

## 9. Sources

- The LiveChat agent app (`my.livechatinc.com`): Billing → Subscription; Team → Agents, Chatbots, Groups; Reports → Total chats
  (with `?date_from&date_to&group[]=`), Tags usage; Settings → Pre-chat form, Ticket form, Transcript forwarding, Trusted
  domains; Automate → Routing rules, API access; Apps → Marketplace (*Microsoft Dynamics Cases*, API request packages).
- UAT: `incidents?$apply=filter(createdon …)/groupby((caseorigincode),aggregate($count as n))`; `systemusers` by `domainname` /
  `internalemailaddress`.
- Docs: platform.text.com/docs (messaging/agent-chat-api, messaging/customer-chat-api, management/configuration-api,
  management/webhooks, data-reporting/reports-api, authorization/personal-access-tokens, authorization/oauth-authorization,
  authorization/scopes, authorization/customer-authorization, extending-chat-widget/javascript-api,
  extending-chat-widget/custom-identity-provider, extending-agent-app, guides/livechat-apps), platform.text.com/pricing,
  livechat.com/pricing-legacy, livechat.com/legal/data-storage-policy, livechat.com/help/use-livechat-with-content-security-policy,
  livechat.com/help/prepare-chat-gdpr, livechat.com/marketplace/apps/microsoft-dynamics-cases,
  github.com/livechat/chat-widget-adapters (widget-react).
