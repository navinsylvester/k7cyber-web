import Link from 'next/link'
import React from 'react'

import { Logo } from '@/components/Logo/Logo'
import { Bell } from '@/components/partner/Parts'
import { HeaderShell } from '@/components/support/Header.client'
import { LEARNING } from '@/lib/learning/model'
import { unreadCount } from '@/lib/learning/notify'
import { isDesk, tryLearner } from '@/lib/learning/session'
import { initials } from '@/lib/support/format'

import { signOutAction } from '@/app/(learning)/learning/actions'

/* K7 Learning's header (SiteHeader shape through the shared shell): brand, the learner's links (Home · Courses · Certificates),
   Team for a manager, Desk for L&D, the bell, the theme toggle and the account. Signed out: the door only. */
export const LearningHeader: React.FC = async () => {
  const me = await tryLearner()
  const links = me
    ? [
        { href: LEARNING, label: 'Home', exact: true },
        { href: `${LEARNING}/courses`, label: 'Courses' },
        { href: `${LEARNING}/certificates`, label: 'Certificates', match: [`${LEARNING}/verify`] },
        ...(me.reports.length ? [{ href: `${LEARNING}/team`, label: 'Team' }] : []),
        ...(isDesk(me) ? [{ href: `${LEARNING}/desk`, label: 'Desk' }] : []),
      ]
    : []
  const unread = me ? await unreadCount({ email: me.email, roles: me.roles }) : 0
  return (
    <>
      {me?.dev && (
        <div className="devbar">
          <span>
            <i className="pixel" /> Development sign-in{me.roles.length ? ' · every L&D role' : ''}
          </span>
          <span>K7 Learning</span>
        </div>
      )}
      <HeaderShell
        name="Learning"
        home={LEARNING}
        brand={
          <Link className="brand" href={LEARNING} aria-label="K7 Learning">
            <Logo />
            <span className="label">Learning</span>
          </Link>
        }
        links={links}
        mobileExtra={me ? [{ href: `${LEARNING}/profile`, label: 'Your record' }, { href: `${LEARNING}/notifications`, label: 'Notifications' }] : [{ href: `${LEARNING}/sign-in`, label: 'Sign in' }]}
        account={
          me ? (
            <form action={signOutAction}>
              <Bell href={`${LEARNING}/notifications`} unread={unread} />
              <Link className="who" href={`${LEARNING}/profile`} title={me.email}>
                <span className="avatar" aria-hidden="true">
                  {initials(me.name || me.email)}
                </span>
                <span className="who-name">{me.name || me.email}</span>
              </Link>
              <button className="link-u textbtn" type="submit">
                Sign out
              </button>
            </form>
          ) : (
            <Link className="btn btn-line btn-sm" href={`${LEARNING}/sign-in`}>
              Sign in →
            </Link>
          )
        }
      />
    </>
  )
}
