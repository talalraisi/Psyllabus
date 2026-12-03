'use client'

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import DashboardLayout from '@/components/DashboardLayout'
import { Page, PageHeader } from '@/components/PageShell'
import Select from '@/components/Select'
import Sheet, { SHEET_CSS } from '@/components/Worksheet'
import { createClient } from '@/lib/supabase'
import { getCurrentUser } from '@/lib/auth'
import { getProfile, getSyllabus } from '@/lib/cache'
import { accessibleSubjects } from '@/lib/access'
import { IB_CORE_SUBJECTS } from '@/lib/ib-points'
import { shownName } from '@/lib/course-levels'
import { fetchAll } from '@/lib/fetch-all'

/**
 * Worksheets, for teachers: choose a subject, the topics and how many
 * questions, and print a sheet for class from the question bank, with a mark
 * scheme on its own page at the back. "New set" draws again.
 *
 * Printing: the sheet is drawn a second time straight under <body>, and the
 * print styles hide everything else, so the printout is the sheet alone with
 * no blank pages where the app was.
 */

const COUNTS = [5, 10, 15, 20, 30]

function shuffle(list) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Spread the questions across the chosen topics rather than piling on one. */
function spread(rows, count) {
  const byTopic = new Map()
  for (const r of shuffle(rows)) {
    if (!byTopic.has(r.topic)) byTopic.set(r.topic, [])
    byTopic.get(r.topic).push(r)
  }
  const queues = [...byTopic.values()]
  const out = []
  while (out.length < count && queues.some((q) => q.length)) {
    for (const q of queues) if (q.length && out.length < count) out.push(q.shift())
  }
  return out
}

export default function WorksheetPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [profile, setProfile] = useState(null)
  const [subject, setSubject] = useState('')
  const [rows, setRows] = useState([])
  const [chosen, setChosen] = useState(() => new Set())
  const [count, setCount] = useState(10)
  const [type, setType] = useState('mixed')
  const [answers, setAnswers] = useState(true)
  const [title, setTitle] = useState('')
  const [sheet, setSheet] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    ;(async () => {
      const user = await getCurrentUser(supabase)
      if (!user) return router.push('/login')
      const p = await getProfile(supabase, user.id)
      if (!p) return router.push('/onboarding')
      if (!live) return
      setProfile(p)
      setSubject(accessibleSubjects(p).find((s) => !IB_CORE_SUBJECTS.includes(s)) || '')
    })()
    return () => {
      live = false
    }
  }, [supabase, router])

  // The topics of the chosen subject, in syllabus order.
  useEffect(() => {
    if (!subject) return
    let live = true
    getSyllabus(supabase, [subject]).then((r) => {
      if (!live) return
      setRows([...(r || [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)))
      setChosen(new Set())
      setSheet(null)
    })
    return () => {
      live = false
    }
  }, [supabase, subject])

  const topics = useMemo(() => [...new Set(rows.map((r) => r.topic).filter(Boolean))], [rows])
  const subjects = profile ? accessibleSubjects(profile).filter((s) => !IB_CORE_SUBJECTS.includes(s)) : []
  const shown = subject ? shownName(subject, profile) : ''

  const toggle = (t) =>
    setChosen((prev) => {
      const next = new Set(prev)
      if (next.has(t)) next.delete(t)
      else next.add(t)
      return next
    })

  const make = async () => {
    if (!subject || busy) return
    setBusy(true)
    setError('')
    const picked = chosen.size ? [...chosen] : topics
    const { data, error: e } = await fetchAll(() => {
      let q = supabase.from('questions').select('id, topic, question_type').eq('subject', subject).eq('verified', true).is('retired_at', null).in('topic', picked)
      if (type !== 'mixed') q = q.eq('question_type', type)
      return q
    })
    if (e || !data?.length) {
      setBusy(false)
      setError(e ? 'That did not load. Try again.' : 'No questions for that choice yet. Try more topics or another question type.')
      return
    }
    const ids = spread(data, count).map((r) => r.id)
    const { data: full } = await supabase.from('questions').select('*').in('id', ids)
    const order = new Map(topics.map((t, i) => [t, i]))
    const questions = (full || []).sort((a, b) => (order.get(a.topic) ?? 0) - (order.get(b.topic) ?? 0))
    setSheet({
      title: title.trim() || (chosen.size === 1 ? picked[0] : `${shown} worksheet`),
      subject: shown,
      questions,
    })
    setBusy(false)
  }

  return (
    <DashboardLayout profile={profile}>
      <style>{SHEET_CSS}</style>
      <Page width="wide">
        <PageHeader eyebrow="For your class" title="Worksheets" subtitle="Questions from the bank, ready to print, with the mark scheme on its own page at the back." friends={false} />

        <div className="grid gap-8 lg:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="flex flex-col gap-5 lg:sticky lg:top-6 lg:self-start">
            <div>
              <p className="label">Subject</p>
              <Select value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject" className="w-full">
                {subjects.map((s) => (
                  <option key={s} value={s}>
                    {shownName(s, profile)}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <div className="flex items-baseline justify-between">
                <p className="label">Topics</p>
                <span className="text-[12px]" style={{ color: 'var(--text-faint)' }}>
                  {chosen.size ? `${chosen.size} chosen` : 'All of them'}
                </span>
              </div>
              <ul className="max-h-[300px] overflow-y-auto rounded-[12px] border p-1.5" style={{ borderColor: 'var(--border-strong)' }}>
                {topics.map((t) => (
                  <li key={t}>
                    <label className="flex cursor-pointer items-start gap-2.5 rounded-[8px] px-2 py-2 text-[13px] hover:bg-[var(--surface-sunken)]">
                      <input type="checkbox" checked={chosen.has(t)} onChange={() => toggle(t)} className="mt-[2px] h-[15px] w-[15px] shrink-0 accent-[var(--brand)]" />
                      <span>{t}</span>
                    </label>
                  </li>
                ))}
                {!topics.length && (
                  <li className="px-2 py-3 text-[13px]" style={{ color: 'var(--text-faint)' }}>
                    {subject ? 'Loading topics…' : 'No subjects open yet.'}
                  </li>
                )}
              </ul>
            </div>

            <div>
              <p className="label">Questions</p>
              <div className="flex flex-wrap gap-1.5">
                {COUNTS.map((n) => (
                  <button key={n} type="button" aria-pressed={count === n} onClick={() => setCount(n)} className={`rounded-full border px-3.5 py-1.5 text-[13px] font-semibold tabular-nums ${count === n ? 'chip-active' : 'chip'}`}>
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="label">Type</p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  ['mixed', 'Mixed'],
                  ['mcq', 'Multiple choice'],
                  ['short_answer', 'Written'],
                ].map(([v, l]) => (
                  <button key={v} type="button" aria-pressed={type === v} onClick={() => setType(v)} className={`rounded-full border px-3.5 py-1.5 text-[13px] font-semibold ${type === v ? 'chip-active' : 'chip'}`}>
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="label">Title</p>
              <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 80))} placeholder={`${shown || 'Subject'} worksheet`} className="input w-full" />
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px]">
              <input type="checkbox" checked={answers} onChange={(e) => setAnswers(e.target.checked)} className="h-[15px] w-[15px] accent-[var(--brand)]" />
              Mark scheme at the back
            </label>

            <button type="button" onClick={make} disabled={!subject || busy} className="btn btn-solid control-lg w-full disabled:opacity-50">
              {busy ? 'Choosing questions…' : sheet ? 'New set' : 'Make worksheet'}
            </button>
            {error && <p className="text-[12.5px] text-[var(--status-weak)]">{error}</p>}
          </aside>

          <section className="min-w-0">
            {sheet ? (
              <>
                <div className="mb-4 flex flex-wrap items-center gap-3">
                  <button type="button" onClick={() => window.print()} className="btn btn-solid control-md">
                    Print or save as PDF
                  </button>
                  <span className="text-[12.5px]" style={{ color: 'var(--text-faint)' }}>
                    {sheet.questions.length < count ? `Only ${sheet.questions.length} questions for that choice.` : 'Not happy with one? Make a new set.'}
                  </span>
                </div>
                <div className="ws-paper elev rounded-[14px] border" style={{ borderColor: 'var(--border-strong)' }}>
                  <Sheet sheet={sheet} answers={answers} />
                </div>
                {typeof document !== 'undefined' && createPortal(<Sheet sheet={sheet} answers={answers} print />, document.body)}
              </>
            ) : (
              <div className="grid min-h-[320px] place-items-center rounded-[14px] border border-dashed p-8 text-center" style={{ borderColor: 'var(--border-strong)' }}>
                <div className="max-w-sm">
                  <p className="text-[15px] font-semibold">Your worksheet appears here</p>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    Choose topics, or leave them all, pick how many questions, and press Make worksheet. Every question comes from the checked bank.
                  </p>
                </div>
              </div>
            )}
          </section>
        </div>
      </Page>
    </DashboardLayout>
  )
}
