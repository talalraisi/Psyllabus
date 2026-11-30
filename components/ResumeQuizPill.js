'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { readOpenQuiz, clearOpenQuiz, onOpenQuizChange } from '@/lib/quiz-resume'

/**
 * A test you left part-way, one tap from anywhere in the dashboard.
 *
 * Bottom left: the right-hand corner already holds feedback and the session
 * timer (components/TimerPill.js). Hidden on the quiz page itself, which
 * picks the test up on its own.
 */
export default function ResumeQuizPill({ userId }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(null)

  useEffect(() => {
    if (!userId) return
    const read = () => setOpen(readOpenQuiz(userId))
    read()
    return onOpenQuizChange(read)
  }, [userId, pathname])

  if (!open || pathname === '/dashboard/quiz') return null

  const answered = Object.values(open.answers || {}).filter((a) => a != null && String(a).trim() !== '').length

  return (
    <div className="fixed bottom-4 left-4 z-40 flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] py-1.5 pl-4 pr-1.5 shadow-[var(--shadow-raised)] sm:max-w-sm">
      <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--brand)]" aria-hidden="true" />
      <span className="min-w-0 truncate text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
        <span className="font-semibold text-[var(--text)]">Test in progress</span>
        {' · '}
        {answered} of {open.questionIds.length} answered
      </span>
      <Link href={open.href} className="btn btn-solid control-sm shrink-0 rounded-full px-3 text-xs">
        Resume
      </Link>
      <button
        type="button"
        onClick={() => {
          clearOpenQuiz()
          setOpen(null)
        }}
        aria-label="Drop this test"
        title="Drop this test"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[15px] leading-none transition-colors hover:bg-[var(--surface-sunken)]"
        style={{ color: 'var(--text-faint)' }}
      >
        ×
      </button>
    </div>
  )
}
