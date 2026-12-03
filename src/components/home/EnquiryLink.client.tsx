'use client'

import React from 'react'

/**
 * A call to action that opens the homepage's enquiry form (09 · Contact) already pointed at what the visitor was reading
 * (2026-12-03, Navin: the sections had no calls to action): the topic set in the form's "I'm interested in" list and, while
 * the message is empty or still holds an earlier prefill (never the visitor's own words), a first line to start from; then
 * the name field takes the focus. Without script it is a plain link to the form.
 */
export function EnquiryLink({
  topic,
  note,
  className,
  children,
}: {
  topic?: string
  note?: string
  className?: string
  children: React.ReactNode
}) {
  const prefill = () => {
    const sel = document.getElementById('ss-topic') as HTMLSelectElement | null
    if (sel && topic) {
      const o = Array.from(sel.options).find((x) => x.value === topic || x.text === topic)
      if (o) sel.value = o.value
    }
    const msg = document.getElementById('ss-message') as HTMLTextAreaElement | null
    if (msg && note && (!msg.value.trim() || msg.value === msg.dataset.prefill)) {
      msg.value = note
      msg.dataset.prefill = note
    }
    window.setTimeout(() => document.getElementById('ss-name')?.focus({ preventScroll: true }), 450)
  }
  return (
    <a className={className} href="#contact" onClick={prefill}>
      {children}
    </a>
  )
}
