'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import DashboardLayout from '@/components/DashboardLayout'
import { Page, PageHeader } from '@/components/PageShell'
import Select from '@/components/Select'
import { IconArrowRight } from '@/components/Icons'
import BankQuestion from '@/components/BankQuestion'
import { createClient } from '@/lib/supabase'
import { getCurrentUser } from '@/lib/auth'
import { getProfile, getSyllabus } from '@/lib/cache'
import { accessibleSubjects } from '@/lib/access'
import { IB_CORE_SUBJECTS } from '@/lib/ib-points'
import { shownName } from '@/lib/course-levels'
import { displaySubtopic } from '@/lib/progress'
import { usePicks, togglePick, setPicks, MAX_PICKS } from '@/lib/worksheet-picks'

/**
 * The question bank, open: every checked question in a subject, searchable
 * and filtered by topic, subtopic, type and marks, with its answer and
 * markscheme a click away. Pick questions as you go and they become a
 * worksheet (app/dashboard/worksheet, "My picks").
 */

const PAGE = 20
const MARKS = [
  ['any', 'Any marks'],
  ['1', '1 mark'],
  ['2-3', '2–3 marks'],
  ['4+', '4+ marks'],
]

export default function QuestionBankPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [profile, setProfile] = useState(null)
  const [userId, setUserId] = useState(null)
  const [subject, setSubject] = useState('')
  const [rows, setRows] = useState([])
  const [topic, setTopic] = useState('')
  const [subtopic, setSubtopic] = useState('')
  const [type, setType] = useState('all')
  const [marks, setMarks] = useState('any')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [total, setTotal] = useState(null)
  const [page, setPage] = useState(0)
  const [busy, setBusy] = useState(false)
  const picks = usePicks(userId)

  useEffect(() => {
    let live = true
    ;(async () => {
      const user = await getCurrentUser(supabase)
      if (!user) return router.push('/login')
      const p = await getProfile(supabase, user.id)
      if (!p) return router.push('/onboarding')
      if (!live) return
      setUserId(user.id)
      setProfile(p)
      setSubject(accessibleSubjects(p).find((s) => !IB_CORE_SUBJECTS.includes(s)) || '')
    })()
    return () => {
      live = false
    }
  }, [supabase, router])

  useEffect(() => {
    if (!subject) return
    let live = true
    getSyllabus(supabase, [subject]).then((r) => live && setRows([...(r || [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))))
    return () => {
      live = false
    }
  }, [supabase, subject])

  // Typing settles for a moment before it searches.
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 350)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    if (!subject) return
    let live = true
    ;(async () => {
      setBusy(true)
      let q = supabase
        .from('questions')
        .select('id, subject, topic, subtopic, question_type, stem, options, correct_answer, accepted_answers, explanation, marks, markscheme, stimulus, stimulus_kind, figure', { count: 'exact' })
        .eq('subject', subject)
        .eq('verified', true)
      if (topic) q = q.eq('topic', topic)
      if (subtopic) q = q.eq('subtopic', subtopic)
      if (type !== 'all') q = q.eq('question_type', type)
      if (marks === '1') q = q.eq('marks', 1)
      if (marks === '2-3') q = q.gte('marks', 2).lte('marks', 3)
      if (marks === '4+') q = q.gte('marks', 4)
      if (query) q = q.ilike('stem', `%${query.replace(/[%_\\]/g, (c) => `\\${c}`)}%`)
      const { data, count } = await q.order('topic').order('subtopic').order('id').range(page * PAGE, page * PAGE + PAGE - 1)
      if (!live) return
      setResults((prev) => (page === 0 ? data || [] : [...prev, ...(data || [])]))
      setTotal(count ?? null)
      setBusy(false)
    })()
    return () => {
      live = false
    }
  }, [supabase, subject, topic, subtopic, type, marks, query, page])

  const topics = useMemo(() => [...new Set(rows.map((r) => r.topic).filter(Boolean))], [rows])
  const subtopics = useMemo(() => rows.filter((r) => r.topic === topic).map((r) => r.subtopic), [rows, topic])
  const subjects = profile ? accessibleSubjects(profile).filter((s) => !IB_CORE_SUBJECTS.includes(s)) : []

  // Any change of filter starts the list again from the top.
  const filter = (fn) => (v) => {
    fn(v)
    setPage(0)
  }

  return (
    <DashboardLayout profile={profile}>
      <Page width="wide">
        <PageHeader eyebrow="For your class" title="Question bank" subtitle="Every checked question, with its answer and markscheme. Pick the ones you want and make them into a worksheet." friends={false} />

        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1.4fr_1.4fr]">
          <Select value={subject} onChange={(e) => { setSubject(e.target.value); setTopic(''); setSubtopic(''); setPage(0) }} aria-label="Subject" className="w-full">
            {subjects.map((s) => (
              <option key={s} value={s}>
                {shownName(s, profile)}
              </option>
            ))}
          </Select>
          <Select value={topic} onChange={(e) => { setTopic(e.target.value); setSubtopic(''); setPage(0) }} aria-label="Topic" className="w-full">
            <option value="">All topics</option>
            {topics.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
          <Select value={subtopic} onChange={(e) => filter(setSubtopic)(e.target.value)} aria-label="Subtopic" className="w-full" disabled={!topic}>
            <option value="">{topic ? 'All subtopics' : 'Choose a topic first'}</option>
            {subtopics.map((s) => (
              <option key={s} value={s}>
                {displaySubtopic(s)}
              </option>
            ))}
          </Select>
        </div>
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <input value={search} onChange={(e) => { setSearch(e.target.value.slice(0, 80)); setPage(0) }} placeholder="Search the questions" className="input min-w-[220px] flex-1" aria-label="Search the questions" />
          <Select value={type} onChange={(e) => filter(setType)(e.target.value)} aria-label="Type">
            <option value="all">All types</option>
            <option value="mcq">Multiple choice</option>
            <option value="short_answer">Written</option>
          </Select>
          <Select value={marks} onChange={(e) => filter(setMarks)(e.target.value)} aria-label="Marks">
            {MARKS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </div>

        <p className="mb-4 text-[12.5px]" style={{ color: 'var(--text-faint)' }}>
          {total == null ? (busy ? 'Searching…' : '') : `${total.toLocaleString()} question${total === 1 ? '' : 's'}`}
        </p>

        <ul className="flex flex-col gap-3 pb-28">
          {results.map((q) => (
            <BankQuestion key={q.id} q={q} picked={picks.includes(q.id)} full={picks.length >= MAX_PICKS} onPick={() => togglePick(userId, q.id)} />
          ))}
          {!busy && total === 0 && (
            <li className="rounded-[14px] border border-dashed p-8 text-center text-[13.5px]" style={{ borderColor: 'var(--border-strong)', color: 'var(--text-muted)' }}>
              Nothing matches. Try fewer filters or other words.
            </li>
          )}
          {total != null && results.length < total && (
            <li className="flex justify-center pt-2">
              <button type="button" onClick={() => setPage((p) => p + 1)} disabled={busy} className="btn btn-outline control-md disabled:opacity-50">
                {busy ? 'Loading…' : 'Show more'}
              </button>
            </li>
          )}
        </ul>

        {picks.length > 0 && (
          <div className="fixed inset-x-0 bottom-5 z-30 flex justify-center px-4">
            <div className="elev-lg flex items-center gap-3 rounded-full border py-2 pl-5 pr-2" style={{ borderColor: 'var(--brand)', background: 'var(--surface)' }}>
              <span className="text-[13.5px] font-semibold tabular-nums">
                {picks.length} picked{picks.length >= MAX_PICKS ? ' (the most)' : ''}
              </span>
              <button type="button" onClick={() => setPicks(userId, [])} className="text-[12.5px] font-medium hover:underline" style={{ color: 'var(--text-faint)' }}>
                Clear
              </button>
              <Link href="/dashboard/worksheet?picked=1" className="btn btn-solid control-md gap-1.5">
                Make worksheet
                <IconArrowRight width={15} height={15} />
              </Link>
            </div>
          </div>
        )}
      </Page>
    </DashboardLayout>
  )
}
