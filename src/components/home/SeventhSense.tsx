import configPromise from '@payload-config'
import { getPayload } from 'payload'
import Link from 'next/link'
import React from 'react'

import { ContactForm, type HomeFormField } from './ContactForm.client'
import { Customers, type HomeQuote } from './Customers.client'
import { barlow, bigShoulders } from './fonts'
import { Ascii } from './Ascii.client'
import { halftoneHTML, rulerHTML } from './ascii'
import { industryIconSVG, jobIconSVG, labsPlateSVG } from './hatch'
import { EnquiryLink } from './EnquiryLink.client'
import { HomeFooter } from './HomeFooter'
import { ModulePicker } from './ModulePicker.client'

/* The homepage: "K7 Seventh Sense Landing" (designs/home/Seventh-Sense-Landing.html), ported section by section. The site
   header frames it (its homepage variant: no toggle, no action, the menu on the right edge) and the artboard's footer closes it
   (HomeFooter, on the Footer global's links; layout.tsx leaves SiteFooter out here). Styles: home.css.
   Copy lives here, as on the Labs landing: a designed page, not a CMS page. The CMS still owns its SEO (the "home" page's
   meta), the enquiry form ("Homepage enquiry") and whether the industry and Why K7 pages exist yet. */

export const HOME_FORM = 'Homepage enquiry'

const Arrow: React.FC<{ stroke?: string; size?: number }> = ({
  stroke = 'currentColor',
  size = 20,
}) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    fill="none"
    stroke={stroke}
    strokeWidth="3"
    strokeLinecap="square"
    aria-hidden="true"
  >
    <path d="M4 12h14M13 6l6 6-6 6" />
  </svg>
)

const Slash: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 48 73" aria-hidden="true">
    <polygon points="33.5,0 48,0 14.5,73 0,73" fill="#EC6A23" />
  </svg>
)

const FEEDS = ['Endpoints', 'Servers', 'OT', 'Network', 'Mobile', 'Cloud']
const SOURCES = ['Endpoints', 'Servers', 'OT', 'Network', 'Mobile', 'Cloud', 'Identities', 'Data']

const STEPS = [
  {
    n: '01',
    name: 'Sensor',
    text: 'Proprietary and unified. One agent on the endpoint instead of a stack of them.',
    mod: '',
  },
  {
    n: '02',
    name: 'Platform',
    text: 'Where it all lives. Every signal read together, not one report at a time.',
    mod: ' is-platform',
  },
  {
    n: '03',
    name: 'Agentic SOC',
    text: 'Cybersecurity, simplified. The sorting is done, so your people decide instead of dig.',
    mod: ' is-soc',
  },
]
/* What each stage hands on. */
const DROPS = ['Raw', 'Correlated', 'Decided']

const JOBS: {
  n: string
  job: string
  title: string
  text: string
  tags: string[]
}[] = [
  {
    n: '01',
    job: 'Infrastructure',
    title: 'Guard everything that computes',
    text: 'Prevention, detection and response, from the laptop to the plant floor.',
    tags: ['Endpoints', 'Servers', 'OT', 'Network', 'Mobile', 'Cloud'],
  },
  {
    n: '02',
    job: 'Data',
    title: 'Know where your data goes',
    text: 'Control over where sensitive data lives and moves, with the reports auditors ask for.',
    tags: ['Data Loss Prevention', 'Compliance reporting'],
  },
  {
    n: '03',
    job: 'Patching',
    title: 'Close the gap before it is found',
    text: 'Vulnerabilities found and patched automatically, on every operating system you run.',
    tags: ['Vulnerability identification', 'Automated patching'],
  },
  {
    n: '04',
    job: 'Compliance',
    title: 'Stay audit-ready, every day',
    text: 'Continuous, auditable, and mapped to the frameworks that matter to you.',
    tags: ['DPDP', 'PCI DSS', 'ISO 27001', 'GDPR', 'CBUAE', 'ADHICS'],
  },
]

const CORE = [
  ['EPP', 'Endpoint Protection Platform'],
  ['EDR', 'Endpoint Detection and Response'],
  ['XDR', 'Extended Detection and Response'],
  ['MDR', 'Managed Detection and Response'],
]
const ADDONS = [
  'Data Loss Protection',
  'Identity & Access Management',
  'Patch Management',
  'Advanced Endpoint Management',
  'Agentic SOC',
  'Log Retention',
  'File Security Monitoring',
]

/* 07 · K7 Labs' doors: the research pages, all in code (src/app/(frontend)/research). */
const LABS_LINKS = [
  ['Lab blog', '/research/lab-blog'],
  ['Threat reports', '/research/threat-reports'],
  ['Top threats', '/research/top-threats'],
  ['Vulnerabilities', '/research/vulnerability-information'],
]

const MARQUEE = 'BFSI / Education / Government / Healthcare / Manufacturing / IT·ITES / Retail /'

/* Each card opens its industry page once that page is published (the slugs the site menu uses); until then it goes to the form. */
const INDUSTRIES: { slug: string; name: string; text: string }[] = [
  {
    slug: 'bfsi',
    name: 'BFSI',
    text: 'Branches, core banking and payments, with reporting mapped to PCI DSS and CBUAE.',
  },
  {
    slug: 'education',
    name: 'Education',
    text: 'Campus labs, staff devices and student data, managed centrally across every site.',
  },
  {
    slug: 'government',
    name: 'Government',
    text: 'Citizen data kept sovereign: locally supported and aligned to DPDP.',
  },
  {
    slug: 'healthcare',
    name: 'Healthcare',
    text: 'Clinical endpoints and patient records, with DLP and ADHICS-ready reporting.',
  },
  {
    slug: 'manufacturing',
    name: 'Manufacturing',
    text: 'From office IT to plant-floor OT, without stopping the line.',
  },
  {
    slug: 'it-ites',
    name: 'IT/ITES',
    text: 'Identity, data loss and patch controls for hybrid teams working to strict SLAs.',
  },
  {
    slug: 'retail',
    name: 'Retail',
    text: 'Stores, POS terminals and warehouses, protected the same way from one console.',
  },
]

const STATS = [
  ['30+', 'Years', 'Multi-decade expertise'],
  ['Millions', 'of Devices', 'Extensive sources of telemetry'],
  ['27', 'Countries', 'Geographically distributed threat intelligence'],
]

/* Channel 01 is the approved quote already on the site (Hadi Express Exchange, CBUAE audit); 02 and 03 are the design's sample
   copy and stay marked as such until approved quotes replace them. */
const QUOTES: HomeQuote[] = [
  {
    channel: 'Exchange House',
    quote:
      'We engaged K7 Cyber Security to audit our compliance with CBUAE’s IT guidelines on Business Continuity Management and Information Security. We are extremely pleased with the approach, methodology, and professionalism demonstrated by the team from K7 and appreciate the comprehensive and well-structured audit report that was submitted.',
    name: 'Arun Henry',
    role: 'Hadi Express Exchange',
  },
  {
    channel: 'Healthcare Group',
    quote:
      'We have hospitals across four cities. Rolling out K7 took weeks, not months, and the compliance reports have made our ADHICS audits far less painful.',
    name: '[Customer name]',
    role: 'CIO, Healthcare Group',
  },
  {
    channel: 'Manufacturing',
    quote:
      'What stood out was accountability. When we had an incident at 2 a.m., the K7 team was already on it before we called.',
    name: '[Customer name]',
    role: 'IT Director, Manufacturing Company',
  },
]

/* Plain text of a Lexical value (the form's confirmation message). */
const plain = (node: unknown): string => {
  if (!node || typeof node !== 'object') return ''
  const n = node as { root?: unknown; text?: unknown; children?: unknown[] }
  if (n.root) return plain(n.root)
  if (typeof n.text === 'string') return n.text
  return (n.children ?? []).map(plain).join(' ').replace(/\s+/g, ' ').trim()
}

async function loadCms() {
  const payload = await getPayload({ config: configPromise })
  const [forms, pages] = await Promise.all([
    payload.find({
      collection: 'forms',
      where: { title: { equals: HOME_FORM } },
      limit: 1,
      pagination: false,
    }),
    payload.find({
      collection: 'pages',
      where: { slug: { in: [...INDUSTRIES.map((i) => i.slug), 'why-k7', 'k7-seventh-sense', 'partners'] } },
      draft: false,
      overrideAccess: false,
      limit: 50,
      pagination: false,
      select: { slug: true },
    }),
  ])
  return { form: forms.docs[0] ?? null, published: new Set(pages.docs.map((p) => p.slug)) }
}

export async function SeventhSenseHome() {
  const { form, published } = await loadCms()

  return (
    <div className={`ss ${bigShoulders.variable} ${barlow.variable}`}>
      <main id="main">
        {/* ---------- Hero ---------- */}
        <section className="ss-hero" id="top">
          <div className="m-wrap ss-hero-in">
            <div className="m-mono ss-meta">
              <span>K7 Seventh Sense · Unified Endpoint-To-SOC Security Platform</span>
              <span className="ss-live">
                <span className="ss-seven" aria-hidden="true">
                  {Array.from({ length: 6 }, (_, i) => (
                    <span key={i} />
                  ))}
                  <span className="m-blink" />
                </span>
                The seventh is live
              </span>
            </div>
            <div className="ss-hero-body">
              <h1 className="m-d ss-h1">
                <span className="m-in1">Seventh</span>{' '}
                <span className="m-in2">
                  <Slash className="m-slash" />
                  <span className="m-out3">Sense</span>
                </span>
              </h1>
              <div className="ss-hero-side">
                <p className="m-d ss-hero-claim">
                  Your tools see events. Seventh Sense sees the attack.
                </p>
                <div>
                  <p className="ss-hero-text">
                    One sensor, one platform and one agentic SOC that read endpoints, identities,
                    data, vulnerabilities and behaviour together, so your team sees past the
                    obvious.
                  </p>
                  <div className="ss-actions">
                    <a className="m-btn ss-btn ss-btn-signal" href="#contact">
                      Request Demo
                      <Arrow />
                    </a>
                    <a className="m-btn ss-btn ss-btn-line" href="#how">
                      See how it works
                    </a>
                  </div>
                </div>
              </div>
            </div>
            <div
              className="ss-feeds"
              role="img"
              aria-label="Six signal feeds flicker while the seventh, Seventh Sense, holds steady"
            >
              <ul className="ss-feedlist">
                {FEEDS.map((f, i) => (
                  <li className="ss-block ss-feed" key={f}>
                    <span className="m-mono">{f}</span>
                    <Ascii kind="tower" seed={i + 1} className="ss-tower" />
                  </li>
                ))}
                <li className="ss-block ss-feed is-seventh">
                  <span className="m-mono">The 7th · Seventh Sense</span>
                  <Ascii kind="tower" seed={0} className="ss-tower" />
                </li>
              </ul>
            </div>
          </div>
        </section>

        <div className="ss-cut" aria-hidden="true">
          <span className="ss-cut-a" />
          <span className="ss-cut-b" />
        </div>

        {/* ---------- 01 · The puzzle ---------- */}
        <section className="ss-puzzle" id="puzzle">
          <div className="m-wrap ss-pad ss-split">
            <div>
              <div className="m-mono ss-kicker">01 · The puzzle</div>
              <h2 className="m-d ss-h2 is-far ss-lines">
                <span>Too many tools.</span>
                <span className="m-out">Not enough people.</span>
              </h2>
              <p className="ss-lede">
                Security got lost in its own puzzle: a console for every problem, a report for every
                console, and never enough people to read them.
              </p>
              <p className="ss-lede">
                K7 Seventh Sense was built to finish the puzzle, not to add another piece.
              </p>
              <div className="ss-cta">
                {published.has('k7-seventh-sense') ? (
                  <Link className="m-btn ss-btn ss-btn-line" href="/k7-seventh-sense">
                    Explore K7 Seventh Sense
                  </Link>
                ) : (
                  <EnquiryLink topic="Platform" className="m-btn ss-btn ss-btn-line">
                    Ask about K7 Seventh Sense
                  </EnquiryLink>
                )}
              </div>
            </div>
            <div className="ss-puzzle-art">
              <Ascii
                kind="cubes"
                className="ss-cubes"
                label="Nine cubes, one for each separate security tool, click into one wall, fold onto the middle one, nine in one, and become a single cube that reads ONE"
              />
              <div className="m-mono ss-ends">
                <span>Nine consoles in</span>
                <span>One platform out</span>
              </div>
            </div>
          </div>
        </section>

        <Ascii kind="march" className="ss-march" />

        {/* ---------- 02 · How it works ---------- */}
        <section id="how" className="ss-light">
          <div className="m-wrap ss-pad">
            <div className="ss-head">
              <div>
                <div className="m-mono ss-kicker">02 · How it works</div>
                <h2 className="m-d ss-h2 ss-lines">
                  <span>Endpoint to SOC.</span>
                  <span className="m-out">One line of sight.</span>
                </h2>
              </div>
              <p className="ss-lede">
                Raw signals go in at the top. One clear verdict comes out at the bottom.
                Everything in between happens in one place.
              </p>
            </div>
            <div className="ss-rack">
              <Ascii
                kind="rack"
                className="ss-rack-art"
                label="A bowling rack in reverse: eight pins drop into the back row, settle as three, and the three settle as one"
              />
              <ol className="ss-rack-key">
                <li className="ss-layer is-in">
                  <div className="ss-layer-head">
                    <span className="m-d ss-layer-n">{SOURCES.length}</span>
                    <span className="m-mono">Sources in</span>
                    <Ascii kind="rackmark" seed={0} className="ss-mark" />
                  </div>
                  <ul className="ss-srcnames">
                    {SOURCES.map((src) => (
                      <li className="m-mono" key={src}>
                        {src}
                      </li>
                    ))}
                  </ul>
                </li>
                <li className="ss-layer is-read">
                  <div className="ss-layer-head">
                    <span className="m-d ss-layer-n">{STEPS.length}</span>
                    <span className="m-mono">Stages, read together</span>
                  </div>
                  <ol className="ss-stagelist">
                    {STEPS.map((s, i) => (
                      <li key={s.n}>
                        <Ascii kind="rackmark" seed={i + 1} className="ss-mark" />
                        <div>
                          <div className="ss-stage-head">
                            <span className="m-mono">{s.n}</span>
                            <span className="m-d">{s.name}</span>
                            <span className="m-mono ss-hand">-&gt; {DROPS[i]}</span>
                          </div>
                          <p>{s.text}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </li>
                <li className="ss-layer is-out">
                  <div className="ss-layer-head">
                    <span className="m-d ss-layer-n">1</span>
                    <span className="m-mono">Verdict out</span>
                    <Ascii kind="rackmark" seed={4} className="ss-mark" />
                  </div>
                  <p className="m-d ss-verdict-word">One clear verdict</p>
                  <EnquiryLink
                    topic="Platform"
                    note="I'd like a demo of K7 Seventh Sense, from our endpoints to the SOC."
                    className="m-btn ss-btn ss-btn-signal ss-verdict-cta"
                  >
                    See it on your estate
                    <Arrow />
                  </EnquiryLink>
                </li>
              </ol>
            </div>
          </div>
        </section>

        <div className="ss-hatch" aria-hidden="true" />

        {/* ---------- 03 · The platform ---------- */}
        <section className="ss-platform" id="platform">
          <div className="m-wrap ss-pad">
            <div className="ss-head">
              <div>
                <div className="m-mono ss-kicker">03 · The platform</div>
                <h2 className="m-d ss-h2">
                  Four jobs. <span className="m-out">One platform.</span>
                </h2>
              </div>
              <p className="ss-lede">
                Infrastructure, data, patching and compliance, protected from one place.
              </p>
            </div>
            <div className="ss-jobs">
              {JOBS.map((j, i) => (
                <div key={j.n}>
                  <div className="ss-job-art" aria-hidden="true">
                    <Ascii kind="band" seed={i} className="ss-job-tex" />
                    <span />
                  </div>
                  <div className="ss-job">
                    <div className="ss-job-head">
                      <span className="m-mono">
                        {j.n} · {j.job}
                      </span>
                      <span
                        className="ss-job-icon"
                        // A drawing built from fixed shapes (hatch.ts), no outside input.
                        dangerouslySetInnerHTML={{ __html: jobIconSVG(i) }}
                      />
                    </div>
                    <h3 className="m-d">{j.title}</h3>
                    <p>{j.text}</p>
                    <ul className="ss-tags">
                      {j.tags.map((t) => (
                        <li className="m-tag" key={t}>
                          {t}
                        </li>
                      ))}
                    </ul>
                    <EnquiryLink
                      topic="Platform"
                      note={`I'd like to know more about ${j.job.toLowerCase()} on K7 Seventh Sense.`}
                      className="m-mono ss-go"
                    >
                      Ask about {j.job.toLowerCase()}
                    </EnquiryLink>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="ss-ascii ss-ruler" aria-hidden="true">
          <pre dangerouslySetInnerHTML={{ __html: rulerHTML() }} />
        </div>

        {/* ---------- 04 · Modules ---------- */}
        <section className="ss-modules ss-light" id="modules">
          <div className="m-wrap ss-pad">
            <div className="ss-head">
              <div>
                <div className="m-mono ss-kicker">04 · Modules</div>
                <h2 className="m-d ss-h2 ss-lines">
                  <span>Start with core.</span>
                  <span className="m-out">Switch on the rest.</span>
                </h2>
              </div>
              <p className="ss-lede">
                Every capability is managed from the same console. Switch one on the day you need
                it.
              </p>
            </div>
            <ModulePicker
              coreCodes={CORE.map(([code]) => code)}
              addons={ADDONS}
              arrow={<Arrow />}
              core={
                <div className="ss-core">
                  <div className="m-mono ss-mods-head">
                    <span>Core · on from day one</span>
                    <span>{CORE.length}</span>
                  </div>
                  <div className="ss-core-grid">
                    {CORE.map(([code, name]) => (
                      <div key={code}>
                        <div className="m-d">{code}</div>
                        <div className="m-mono">{name}</div>
                      </div>
                    ))}
                  </div>
                </div>
              }
            />
          </div>
        </section>

        <div className="ss-marquee" aria-hidden="true">
          <div className="m-mq m-d">
            <span className="m-out">{MARQUEE}</span>
            <span className="m-out">{MARQUEE}</span>
          </div>
        </div>

        {/* ---------- 05 · Industries ---------- */}
        <section className="ss-industries" id="industries">
          <div className="m-wrap ss-pad is-short">
            <div className="ss-head">
              <div>
                <div className="m-mono ss-kicker">05 · Industries</div>
                <h2 className="m-d ss-h2 is-far ss-lines">
                  <span>Security that speaks</span>
                  <span className="m-out">your sector</span>
                </h2>
              </div>
              <p className="ss-lede">
                Every sector has its own regulator, its own estate and its own bad day. We start
                from yours.
              </p>
            </div>
            <div className="ss-cards">
              {INDUSTRIES.map((ind, k) => {
                const body = (
                  <>
                    <span
                      className="ss-card-icon"
                      // A drawing built from fixed shapes (hatch.ts), no outside input.
                      dangerouslySetInnerHTML={{ __html: industryIconSVG(k) }}
                    />
                    <span className="m-d ss-card-name">{ind.name}</span>
                    <span className="ss-card-text">{ind.text}</span>
                  </>
                )
                return published.has(ind.slug) ? (
                  <a className="m-card ss-card" href={`/${ind.slug}`} key={ind.slug}>
                    {body}
                  </a>
                ) : (
                  <EnquiryLink
                    topic="Solutions"
                    note={`I'd like to talk about security for ${ind.name}.`}
                    className="m-card ss-card"
                    key={ind.slug}
                  >
                    {body}
                  </EnquiryLink>
                )
              })}
              <EnquiryLink topic="Solutions" className="m-card ss-card is-talk">
                <span
                  className="ss-card-icon"
                  dangerouslySetInnerHTML={{ __html: industryIconSVG(INDUSTRIES.length) }}
                />
                <span className="m-d ss-card-name">Not on the list?</span>
                <span className="ss-talk">
                  Talk to us
                  <Arrow />
                </span>
              </EnquiryLink>
            </div>
          </div>
        </section>

        <div className="ss-ascii ss-halftone" aria-hidden="true">
          <pre dangerouslySetInnerHTML={{ __html: halftoneHTML() }} />
        </div>

        {/* ---------- 06 · Accountability ---------- */}
        <section id="accountability">
          <div className="m-wrap ss-pad">
            <div className="m-mono ss-kicker">06 · Accountability</div>
            <h2 className="m-d ss-h2 is-far ss-lines">
              <span>You don’t buy security.</span>
              <span className="m-out">You trust someone with it.</span>
            </h2>
            <div className="ss-acc">
              <div className="ss-acc-side is-you">
                <div className="m-d ss-acc-who">You</div>
                <p>
                  Your data, operations, reputation and business continuity sit behind whoever you
                  choose.
                </p>
              </div>
              <div className="ss-acc-stage">
                <Ascii
                  kind="bond"
                  className="ss-bond"
                  label="Two cubes, yours and K7’s, slide together and lock into one block"
                />
                <div className="m-mono ss-acc-cap">Locked in · one bond</div>
              </div>
              <div className="ss-acc-side is-k7">
                <div className="m-d ss-acc-who">K7</div>
                <p>
                  We build cybersecurity around one responsibility: protecting our customers and
                  being there when security matters most.
                </p>
              </div>
              <div className="ss-acc-foot">
                <p className="m-d">One accountable partner. There when it matters most.</p>
                <div className="ss-cta">
                  <EnquiryLink className="m-btn ss-btn ss-btn-signal">
                    Talk to a specialist
                    <Arrow />
                  </EnquiryLink>
                  {published.has('why-k7') && (
                    <Link className="m-btn ss-btn ss-btn-line" href="/why-k7">
                      Why K7
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        <Ascii kind="wire" className="ss-wire" />

        {/* ---------- 07 · K7 Labs ---------- */}
        <section className="ss-labs" id="labs">
          <Ascii kind="dotglobe" className="ss-labs-globe" />
          <div className="m-wrap ss-pad is-short">
            <div className="ss-labs-top">
              <div className="ss-labs-head">
                <div className="m-mono ss-kicker">07 · K7 Labs</div>
                <h2 className="m-d ss-h2 is-far">
                  Hundreds of thousands of samples. <span className="m-out">Every day.</span>
                </h2>
              </div>
              <figure className="ss-labs-plate">
                <div
                  className="ss-labs-tray"
                  role="img"
                  aria-label="A tray of samples as cubes, twelve by eight: most cleared, a few caught in orange, one lifted out on the bench"
                  // A drawing built from fixed shapes (hatch.ts), no outside input.
                  dangerouslySetInnerHTML={{ __html: labsPlateSVG() }}
                />
                <figcaption className="m-mono">A plate of samples · orange: caught</figcaption>
              </figure>
              <div className="ss-labs-body">
                <p className="ss-lede">
                  K7 Labs is one of the world’s leading antimalware research and threat intelligence
                  centres. Every sample it takes apart is one your team never has to meet.
                </p>
                <div className="ss-award">
                  <svg
                    viewBox="0 0 32 32"
                    width="56"
                    height="56"
                    fill="#F4F3F0"
                    role="img"
                    aria-label="Award"
                  >
                    <path d="M12 2h8l6 6v8l-6 6h-8l-6-6V8Z" />
                    <path d="M9 21l5 2.5-2 7.5-2.5-3L6 30Z" />
                    <path d="M23 21l-5 2.5 2 7.5 2.5-3L26 30Z" />
                    <path d="M17 7h3l-4.6 10h-3Z" fill="#EC6A23" />
                  </svg>
                  <span>
                    <span className="m-mono">Award</span>
                    <strong>Real Time Threat List Contributor of the Year</strong>
                    <span className="ss-award-org">Anti-Malware Testing Standards Organization</span>
                  </span>
                </div>
              </div>
            </div>
            <div className="ss-stats">
              {STATS.map(([n, unit, note]) => (
                <div className="ss-stat" key={n}>
                  <div className="m-d ss-stat-n">{n}</div>
                  <div className="m-d ss-stat-u">{unit}</div>
                  <div className="m-mono">{note}</div>
                </div>
              ))}
            </div>
            <div className="ss-cta">
              <Link className="m-btn ss-btn ss-btn-signal" href="/research">
                Visit K7 Labs
                <Arrow />
              </Link>
              <nav className="ss-golist" aria-label="K7 Labs">
                {LABS_LINKS.map(([label, href]) => (
                  <Link className="m-mono ss-go" href={href} key={href}>
                    {label}
                  </Link>
                ))}
              </nav>
            </div>
          </div>
        </section>

        <div className="ss-hatch is-back" aria-hidden="true" />

        {/* ---------- 08 · Customers ---------- */}
        <section className="ss-light" id="customers">
          <div className="m-wrap ss-pad">
            <Customers
              quotes={QUOTES}
              note="CH 02 and CH 03 are sample copy · replace with approved quotes"
            />
            <div className="ss-cta">
              <EnquiryLink
                topic="Platform"
                note="I'd like a demo of K7 Seventh Sense."
                className="m-btn ss-btn ss-btn-signal"
              >
                Request demo
                <Arrow />
              </EnquiryLink>
              {published.has('partners') && (
                <Link className="m-btn ss-btn ss-btn-line" href="/partners">
                  Find a partner
                </Link>
              )}
            </div>
          </div>
        </section>

        <div className="ss-cut is-contact" aria-hidden="true">
          <span className="ss-cut-a" />
          <span className="ss-cut-b" />
        </div>

        {/* ---------- 09 · Contact ---------- */}
        <section className="ss-contact" id="contact">
          <div className="m-wrap ss-pad ss-contact-grid">
            <div>
              <div className="m-mono ss-kicker">09 · Contact</div>
              <h2 className="m-d ss-h2 is-far">Talk to a K7 specialist</h2>
              <div className="ss-contact-row">
                <p>
                  Tell us what you need to protect. A specialist will get back to you within one
                  business day.
                </p>
                <a
                  className="m-btn ss-btn ss-btn-lg ss-btn-ink"
                  href={form ? '#ss-form' : '/contact-us'}
                >
                  Request Demo
                  <Arrow stroke="#EC6A23" />
                </a>
              </div>
            </div>
            {form && (
              <ContactForm
                formId={form.id}
                fields={(form.fields ?? []) as unknown as HomeFormField[]}
                submitLabel={form.submitButtonLabel || 'Send Message'}
                thanks={
                  plain(form.confirmationMessage) ||
                  'Thank you. A K7 specialist will get back to you within one business day.'
                }
              />
            )}
          </div>
        </section>

        <div className="ss-hatch is-end" aria-hidden="true" />
      </main>
      <HomeFooter />
    </div>
  )
}
