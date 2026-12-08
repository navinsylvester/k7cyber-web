import Link from 'next/link'
import React from 'react'

import { DESK, type StaffRole } from '@/lib/learning/model'

export type DeskSection = 'home' | 'courses' | 'assignments' | 'people' | 'certificates' | 'reports' | 'settings'

type Section = { key: DeskSection; label: string; href: string; roles?: StaffRole[] }

/* The learning desk's strip (section 09 `wsbar`): the desk's pages as research tabs. A Learning reporter reads people and reports;
   everything else is the Learning admin's. */
const SECTIONS: Section[] = [
  { key: 'home', label: 'Desk', href: DESK },
  { key: 'courses', label: 'Courses', href: `${DESK}/courses`, roles: ['learningAdmin'] },
  { key: 'assignments', label: 'Assignments', href: `${DESK}/assignments`, roles: ['learningAdmin'] },
  { key: 'people', label: 'People', href: `${DESK}/people`, roles: ['learningAdmin', 'learningReporter'] },
  { key: 'certificates', label: 'Certificates', href: `${DESK}/certificates`, roles: ['learningAdmin'] },
  { key: 'reports', label: 'Reports', href: `${DESK}/reports`, roles: ['learningAdmin', 'learningReporter'] },
  { key: 'settings', label: 'Settings', href: `${DESK}/settings`, roles: ['learningAdmin'] },
]

export const DeskNav: React.FC<{ active: DeskSection; roles: StaffRole[]; counts?: Partial<Record<DeskSection, number>> }> = ({ active, roles, counts = {} }) => (
  <div className="wsbar g-paper">
    <div className="wsbar-in">
      <nav className="rtabs" aria-label="Learning desk">
        {SECTIONS.filter((s) => !s.roles || s.roles.some((r) => roles.includes(r))).map((s) => (
          <Link className="rtab label on-paper" href={s.href} key={s.key} {...(s.key === active ? { 'aria-current': 'page' as const } : {})}>
            <span className="pixel" aria-hidden="true" />
            {s.label}
            {counts[s.key] ? <span className="rtab-n">{String(counts[s.key]).padStart(2, '0')}</span> : null}
          </Link>
        ))}
      </nav>
    </div>
  </div>
)
