'use client'

import React, { useState } from 'react'

/* The chat button (SupportParts S38, docs/support-portal/14-live-chat.md §3). Nothing from LiveChat loads until the customer
   clicks: then the widget is installed with LiveChat's own v2 loader, told who the customer is (name, email and the portal's
   signed hint as session variables, so the agent sees a verified portal customer and the case), and opened. Its cookies are set
   at the customer's own request, so the portal keeps no consent banner (cookie-consent plan). */

/** `license` for a LiveChat account (6189501), `organizationId` for one made as Text; the other is 0 / ''. */
export type LauncherProps = { license: number; organizationId: string; group: number; name: string; email: string; vars: Record<string, string> }

type Queue = unknown[][]
type Widget = {
  _q: Queue
  _h: ((...a: unknown[]) => unknown) | null
  _v: string
  on: (...a: unknown[]) => unknown
  once: (...a: unknown[]) => unknown
  off: (...a: unknown[]) => unknown
  get: (...a: unknown[]) => unknown
  call: (...a: unknown[]) => unknown
  init: () => void
}
type LcWindow = Window & { __lc?: Record<string, unknown>; LiveChatWidget?: Widget; __k7lcStarted?: boolean }

/** LiveChat's documented v2 snippet, written out: a queue that tracking.js drains once it has loaded. `asyncInit` keeps it from
    loading until `init()`. */
const install = (l: LauncherProps): Widget => {
  const w = window as LcWindow
  if (w.LiveChatWidget) return w.LiveChatWidget
  const account = l.organizationId ? { organizationId: l.organizationId, product_name: 'text' } : { license: l.license, product_name: 'livechat' }
  w.__lc = { ...(w.__lc ?? {}), ...account, group: l.group, asyncInit: true, integration_name: 'manual_channels' }
  const widget = { _q: [], _h: null, _v: '2.0' } as unknown as Widget
  const push = (args: unknown[]) => (widget._h ? widget._h(...args) : widget._q.push(args))
  widget.on = (...a) => push(['on', a])
  widget.once = (...a) => push(['once', a])
  widget.off = (...a) => push(['off', a])
  widget.get = (...a) => {
    if (!widget._h) throw new Error("[LiveChatWidget] You can't use getters before load.")
    return push(['get', a])
  }
  widget.call = (...a) => push(['call', a])
  widget.init = () => {
    const s = document.createElement('script')
    s.async = true
    s.type = 'text/javascript'
    s.src = 'https://cdn.livechatinc.com/tracking.js'
    document.head.appendChild(s)
  }
  w.LiveChatWidget = widget
  return widget
}

/** The portal's line button by default; the landing page passes its own classes (`ss-chat`, the artboard's orange cut button) and
    the arrow it ends its actions with. */
export function LiveChatButton({
  launcher,
  label = 'Chat with support',
  small = false,
  className,
  wrapClassName = 'chat-launch',
  hintClassName = 'hint',
  icon = null,
}: {
  launcher: LauncherProps
  label?: string
  small?: boolean
  className?: string
  wrapClassName?: string
  hintClassName?: string
  icon?: React.ReactNode
}) {
  const [state, setState] = useState<'idle' | 'opening' | 'ready' | 'failed'>('idle')

  const open = () => {
    const w = (window as LcWindow).LiveChatWidget
    if (state === 'ready' && w) {
      w.call('maximize')
      return
    }
    if (state === 'opening') return
    setState('opening')
    const widget = install(launcher)
    widget.on('ready', () => setState('ready'))
    if (launcher.name) widget.call('set_customer_name', launcher.name)
    if (launcher.email) widget.call('set_customer_email', launcher.email)
    widget.call('set_session_variables', launcher.vars)
    widget.call('maximize')
    // One script per page, however often the button is pressed (a retry after a failure only asks to open again).
    const w2 = window as LcWindow
    if (!w2.__k7lcStarted) {
      w2.__k7lcStarted = true
      widget.init()
    }
    // A blocker or a dead network leaves the queue undrained: say so rather than spin.
    window.setTimeout(() => setState((s) => (s === 'opening' ? 'failed' : s)), 15_000)
  }

  return (
    <span className={wrapClassName}>
      <button className={className ?? `btn btn-line${small ? ' btn-sm' : ''}`} type="button" onClick={open} aria-busy={state === 'opening'} disabled={state === 'opening'}>
        {state === 'opening' ? 'Opening chat…' : label}
        {icon}
      </button>
      {state === 'failed' && (
        <span className={hintClassName} role="status">
          The chat did not open. A content blocker can stop it: try again, or write to us instead.
        </span>
      )}
    </span>
  )
}
