import Link from 'next/link'
import React from 'react'

export default function LearningNotFound() {
  return (
    <section className="sheet ws g-paper">
      <div className="ws-head">
        <div className="ws-head-main">
          <span className="label muted">K7 Learning · 404</span>
          <h1 className="h-util">Not here.</h1>
          <p className="lede">The page does not exist, or it is not one you can open: a course shows only when it is published and open to your department, or assigned to you.</p>
        </div>
        <div className="ws-actions">
          <Link className="btn btn-primary" href="/learning">
            K7 Learning home →
          </Link>
        </div>
      </div>
    </section>
  )
}
