import type { Metadata } from 'next'
import React from 'react'

import { Empty, NotificationList } from '@/components/learning/Parts'
import { LEARNING } from '@/lib/learning/model'
import { listNotifications } from '@/lib/learning/notify'
import { requireLearner } from '@/lib/learning/session'

import { markAllReadAction } from '../actions'

export const metadata: Metadata = { title: 'Notifications' }

/* The bell's page: the person's notices (assigned, due soon, overdue, passed, certificates; a manager's notices about their
   reports) and, for L&D, the role's (a course whose bank cannot make a test). */
export default async function NotificationsPage() {
  const me = await requireLearner(`${LEARNING}/notifications`)
  const rows = await listNotifications({ email: me.email, roles: me.roles }, 100)
  const unread = rows.filter((r) => !r.readAt).length
  return (
    <section className="sheet ws g-paper">
      <div className="ws-head">
        <div className="ws-head-main">
          <span className="label muted">K7 Learning · notifications</span>
          <h1 className="h-util">Notifications.</h1>
          <p className="lede">What K7 Learning has told you, newest first. The same notices go by email.</p>
        </div>
        <div className="ws-actions">
          {unread ? (
            <form action={markAllReadAction}>
              <button className="btn btn-line btn-sm" type="submit">
                Mark {unread} read
              </button>
            </form>
          ) : null}
        </div>
      </div>
      {rows.length ? <NotificationList rows={rows} /> : <Empty label="Notifications">Nothing yet.</Empty>}
    </section>
  )
}
