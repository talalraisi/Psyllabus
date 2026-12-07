'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import DashboardLayout from '@/components/DashboardLayout'
import { Page, PageHeader } from '@/components/PageShell'
import Select from '@/components/Select'
import Sheet, { SHEET_CSS } from '@/components/Worksheet'
import { createClient } from '@/lib/supabase'
import { getCurrentUser } from '@/lib/auth'
import { getProfile, getSyllabus } from '@/lib/cache'
import { accessibleSubjects } from '@/lib/access'
import { IB_CORE_SUBJECTS } from '@/lib/ib-points'
import { shownName, splitLevel, undecidedLevels } from '@/lib/course-levels'
import { fetchAll } from '@/lib/fetch-all'
import { isTeacher } from '@/lib/account'
import { usePicks, setPicks, togglePick, MAX_PICKS } from '@/lib/worksheet-picks'
import BankQuestion from '@/components/BankQuestion'
import { displaySubtopic } from '@/lib/progress'
import { buildEffectiveProgressMap } from '@/lib/decay'

/**
 * Worksheets, laid out like an exam paper (components/Worksheet.js), for
 * teachers and students alike.
 *
 * Two ways to fill one: "Pick for me" draws from the question bank by topic,
 * spread across the topics chosen; "My picks" uses the questions hand-picked
 * in the question bank (teachers). Any question can be swapped for another on
 * the same topic, or taken out, before printing. Students can start from
 * their weak topics.
 *
 * Printing: the sheet is drawn a second time straight under <body>, and the
 * print styles hide everything else, so the printout is the sheet alone with
 * no blank pages where the app was.
 */

const COUNTS = [5, 10, 15, 20, 30]
const STRONG = new Set(['mastered', 'proficient', 'confident'])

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

/** "Higher level", "Standard level", or nothing when the course is whole. */
function levelLabel(subject, profile) {
  if (undecidedLevels(profile).includes(subject)) return null
  const { level } = splitLevel(subject)
  return level === 'HL' ? 'Higher level' : level === 'SL' ? 'Standard level' : null
}

function Chips({ value, onChange, options }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={`rounded-full border px-3.5 py-1.5 text-[13px] font-semibold tabular-nums ${value === v ? 'chip-active' : 'chip'}`}>
          {l}
        </button>
      ))}
    </div>
  )
}

function Worksheets() {
  const router = useRouter()
  const params = useSearchParams()
  const supabase = useMemo(() => createClient(), [])
  const [profile, setProfile] = useState(null)
  const [userId, setUserId] = useState(null)
  const [subject, setSubject] = useState('')
  const [rows, setRows] = useState([])
  const [progress, setProgress] = useState({})
  const [chosen, setChosen] = useState(() => new Set())
  const [count, setCount] = useState(10)
  const [type, setType] = useState('mixed')
  const [answers, setAnswers] = useState(true)
  const [title, setTitle] = useState('')
  const [sheet, setSheet] = useState(null)
  const [pool, setPool] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [mode, setMode] = useState(params.get('picked') ? 'picked' : 'auto')
  // Choosing questions yourself: every question on a topic, each to put on
  // the worksheet or leave off. `view` flips between that list and the sheet.
  const [pickTopic, setPickTopic] = useState('')
  const [pickSub, setPickSub] = useState('')
  const [pickType, setPickType] = useState('all')
  const [bank, setBank] = useState([])
  const [bankTotal, setBankTotal] = useState(null)
  const [bankPage, setBankPage] = useState(0)
  const [bankBusy, setBankBusy] = useState(false)
  const [view, setView] = useState('choose')
  const picks = usePicks(userId)
  const teacher = isTeacher(profile)

  useEffect(() => {
    let live = true
    ;(async () => {
      const user = await getCurrentUser(supabase)
      if (!user) return router.push('/login')
      const [p, { data: prog }] = await Promise.all([
        getProfile(supabase, user.id),
        supabase.from('progress').select('subject, subtopic, status, updated_at, last_correct_at').eq('user_id', user.id),
      ])
      if (!p) return router.push('/onboarding')
      if (!live) return
      setUserId(user.id)
      setProfile(p)
      setProgress(buildEffectiveProgressMap(prog || []))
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
      const sorted = [...(r || [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      setRows(sorted)
      setChosen(new Set())
      setPickTopic(sorted[0]?.topic || '')
      setPickSub('')
      setBankPage(0)
    })
    return () => {
      live = false
    }
  }, [supabase, subject])

  const topics = useMemo(() => [...new Set(rows.map((r) => r.topic).filter(Boolean))], [rows])
  const pickSubs = useMemo(() => rows.filter((r) => r.topic === pickTopic).map((r) => r.subtopic), [rows, pickTopic])

  const bankQuery = (cols, opts) => {
    let q = supabase.from('questions').select(cols, opts).eq('subject', subject).eq('verified', true).eq('topic', pickTopic)
    if (pickSub) q = q.eq('subtopic', pickSub)
    if (pickType !== 'all') q = q.eq('question_type', pickType)
    return q
  }

  // Every question on the chosen topic, twenty at a time.
  useEffect(() => {
    if (mode !== 'picked' || !subject || !pickTopic) return
    let live = true
    ;(async () => {
      setBankBusy(true)
      const { data, count: n } = await bankQuery(
        'id, subject, topic, subtopic, question_type, stem, options, correct_answer, accepted_answers, explanation, marks, markscheme, stimulus, stimulus_kind, figure',
        { count: 'exact' }
      )
        .order('subtopic')
        .order('id')
        .range(bankPage * 20, bankPage * 20 + 19)
      if (!live) return
      setBank((prev) => (bankPage === 0 ? data || [] : [...prev, ...(data || [])]))
      setBankTotal(n ?? null)
      setBankBusy(false)
    })()
    return () => {
      live = false
    }
    // bankQuery reads exactly these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, supabase, subject, pickTopic, pickSub, pickType, bankPage])

  /** Put every question on this topic on the worksheet (up to the most a sheet holds). */
  const addAll = async () => {
    const { data } = await fetchAll(() => bankQuery('id'))
    const ids = (data || []).map((r) => r.id)
    const next = [...picks, ...ids.filter((id) => !picks.includes(id))]
    if (next.length > MAX_PICKS) setError(`A worksheet holds ${MAX_PICKS} questions, so the first ${MAX_PICKS} are on it.`)
    setPicks(userId, next)
  }
  const removeAll = () => {
    const here = new Set(bank.map((q) => q.id))
    setPicks(userId, picks.filter((id) => !here.has(id)))
  }
  // Topics with a subtopic tested and not yet strong: where practice pays.
  const weak = useMemo(
    () => topics.filter((t) => rows.some((r) => r.topic === t && progress[`${subject}::${r.subtopic}`] && !STRONG.has(progress[`${subject}::${r.subtopic}`]))),
    [topics, rows, progress, subject]
  )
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
    if (busy) return
    setBusy(true)
    setError('')

    if (mode === 'picked') {
      const { data: full, error: e } = await supabase.from('questions').select('*').in('id', picks)
      const byId = new Map((full || []).map((q) => [q.id, q]))
      const questions = picks.map((id) => byId.get(id)).filter(Boolean)
      setBusy(false)
      setView('sheet')
      if (e || !questions.length) return setError(e ? 'That did not load. Try again.' : 'Tick some questions first.')
      const subs = [...new Set(questions.map((q) => q.subject))]
      setPool([])
      setSheet({
        title: title.trim() || 'Worksheet',
        subject: subs.map((s) => shownName(s, profile)).join(' · '),
        level: subs.length === 1 ? levelLabel(subs[0], profile) : null,
        questions,
      })
      return
    }

    if (!subject) return setBusy(false)
    const picked = chosen.size ? [...chosen] : topics
    const { data, error: e } = await fetchAll(() => {
      let q = supabase.from('questions').select('id, topic, question_type').eq('subject', subject).eq('verified', true).in('topic', picked)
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
    setPool(data)
    setSheet({
      title: title.trim() || (chosen.size === 1 ? `Worksheet: ${picked[0]}` : 'Worksheet'),
      subject: shown,
      level: levelLabel(subject, profile),
      questions,
    })
    setBusy(false)
  }

  /** Another question on the same topic, one not on the sheet already. */
  const swap = async (q) => {
    // Optional on purpose: the React Compiler reads this as a dependency
    // while rendering, when there may be no sheet yet.
    const on = new Set((sheet?.questions || []).map((x) => x.id))
    let options = pool.filter((r) => r.topic === q.topic && !on.has(r.id))
    if (!options.length) {
      const { data } = await supabase.from('questions').select('id, topic').eq('subject', q.subject).eq('verified', true).eq('topic', q.topic).eq('question_type', q.question_type).limit(200)
      options = (data || []).filter((r) => !on.has(r.id))
    }
    if (!options.length) return setError('No other question on that topic.')
    const next = shuffle(options)[0]
    const { data: full } = await supabase.from('questions').select('*').eq('id', next.id).maybeSingle()
    if (!full) return
    setSheet((s) => ({ ...s, questions: s.questions.map((x) => (x.id === q.id ? full : x)) }))
  }

  const remove = (q) => {
    setSheet((s) => ({ ...s, questions: s.questions.filter((x) => x.id !== q.id) }))
    if (mode === 'picked' && userId) setPicks(userId, picks.filter((id) => id !== q.id))
  }

  const controls = (q) => (
    <>
      <button type="button" onClick={() => swap(q)} className="rounded-full border px-3 py-1 text-[12px] font-semibold hover:bg-[#f3f3f3]" style={{ borderColor: '#bbb', color: '#333' }}>
        Swap
      </button>
      <button type="button" onClick={() => remove(q)} className="rounded-full border px-3 py-1 text-[12px] font-semibold hover:bg-[#f3f3f3]" style={{ borderColor: '#bbb', color: '#333' }}>
        Remove
      </button>
    </>
  )

  return (
    <DashboardLayout profile={profile}>
      <style>{SHEET_CSS}</style>
      <Page width="wide">
        <PageHeader
          eyebrow={teacher ? 'For your class' : 'Practise on paper'}
          title="Worksheets"
          subtitle={
            teacher
              ? 'Exam-style worksheets from the question bank, ready to print, with the markscheme at the back.'
              : 'Print an exam-style worksheet on any topic, do it on paper, then mark it yourself with the markscheme at the back.'
          }
          friends={!teacher}
        />

        <div className="grid gap-8 lg:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="flex flex-col gap-5 lg:sticky lg:top-6 lg:self-start">
            <Chips
              value={mode}
              onChange={(m) => {
                setMode(m)
                setView('choose')
                setError('')
              }}
              options={[
                ['auto', 'Pick for me'],
                ['picked', `Choose questions (${picks.length})`],
              ]}
            />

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

            {mode === 'picked' ? (
              <>
                <div>
                  <p className="label">Topic</p>
                  <Select value={pickTopic} onChange={(e) => { setPickTopic(e.target.value); setPickSub(''); setBankPage(0); setView('choose') }} aria-label="Topic" className="w-full">
                    {topics.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <p className="label">Subtopic</p>
                  <Select value={pickSub} onChange={(e) => { setPickSub(e.target.value); setBankPage(0); setView('choose') }} aria-label="Subtopic" className="w-full">
                    <option value="">All subtopics</option>
                    {pickSubs.map((x) => (
                      <option key={x} value={x}>
                        {displaySubtopic(x)}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <p className="label">Type</p>
                  <Chips
                    value={pickType}
                    onChange={(v) => { setPickType(v); setBankPage(0); setView('choose') }}
                    options={[
                      ['all', 'All'],
                      ['mcq', 'Multiple choice'],
                      ['short_answer', 'Written'],
                    ]}
                  />
                </div>
                <div className="rounded-[12px] border p-4 text-[13px] leading-relaxed" style={{ borderColor: 'var(--border-strong)', color: 'var(--text-body)' }}>
                  <strong className="font-semibold">{picks.length}</strong> on the worksheet{picks.length >= MAX_PICKS ? ' (the most it holds)' : ''}, in the order you added them.
                  {picks.length > 0 && (
                    <button type="button" onClick={() => setPicks(userId, [])} className="ml-2 font-medium hover:underline" style={{ color: 'var(--text-faint)' }}>
                      Clear all
                    </button>
                  )}
                  {view === 'sheet' && (
                    <button type="button" onClick={() => setView('choose')} className="mt-2 block font-semibold text-[var(--brand)] hover:underline">
                      Back to the questions
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>

                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="label">Topics</p>
                    <span className="text-[12px]" style={{ color: 'var(--text-faint)' }}>
                      {chosen.size ? `${chosen.size} chosen` : 'All of them'}
                    </span>
                  </div>
                  {!teacher && weak.length > 0 && (
                    <button type="button" onClick={() => setChosen(new Set(weak))} className="mb-2 text-[12.5px] font-semibold text-[var(--brand)] hover:underline">
                      Use my weak topics ({weak.length})
                    </button>
                  )}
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
                  <Chips value={count} onChange={setCount} options={COUNTS.map((n) => [n, n])} />
                </div>

                <div>
                  <p className="label">Type</p>
                  <Chips
                    value={type}
                    onChange={setType}
                    options={[
                      ['mixed', 'Mixed'],
                      ['mcq', 'Multiple choice'],
                      ['short_answer', 'Written'],
                    ]}
                  />
                </div>
              </>
            )}

            <div>
              <p className="label">Title</p>
              <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 80))} placeholder="Worksheet" className="input w-full" />
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px]">
              <input type="checkbox" checked={answers} onChange={(e) => setAnswers(e.target.checked)} className="h-[15px] w-[15px] accent-[var(--brand)]" />
              Markscheme at the back
            </label>

            <button type="button" onClick={make} disabled={busy || (mode === 'auto' ? !subject : !picks.length)} className="btn btn-solid control-lg w-full disabled:opacity-50">
              {busy ? 'Making it…' : sheet ? 'Make it again' : 'Make worksheet'}
            </button>
            {error && <p className="text-[12.5px] text-[var(--status-weak)]">{error}</p>}
          </aside>

          <section className="min-w-0">
            {mode === 'picked' && (view === 'choose' || !sheet) ? (
              <>
                <div className="mb-4 flex flex-wrap items-center gap-3">
                  <p className="mr-auto text-[13px]" style={{ color: 'var(--text-muted)' }}>
                    {bankTotal == null ? (bankBusy ? 'Loading the questions…' : '') : `${bankTotal} question${bankTotal === 1 ? '' : 's'} on ${pickSub ? displaySubtopic(pickSub) : pickTopic}. Tick the ones you want.`}
                  </p>
                  {bankTotal > 0 && (
                    <>
                      <button type="button" onClick={addAll} className="btn btn-outline control-sm">
                        Add all {bankTotal}
                      </button>
                      <button type="button" onClick={removeAll} className="btn btn-quiet control-sm">
                        Remove these
                      </button>
                    </>
                  )}
                </div>
                <ul className="flex flex-col gap-3">
                  {bank.map((q) => (
                    <BankQuestion key={q.id} q={q} picked={picks.includes(q.id)} full={picks.length >= MAX_PICKS} onPick={() => togglePick(userId, q.id)} />
                  ))}
                  {!bankBusy && bankTotal === 0 && (
                    <li className="rounded-[14px] border border-dashed p-8 text-center text-[13.5px]" style={{ borderColor: 'var(--border-strong)', color: 'var(--text-muted)' }}>
                      No questions here yet. Try another subtopic or type.
                    </li>
                  )}
                  {bankTotal != null && bank.length < bankTotal && (
                    <li className="flex justify-center pt-2">
                      <button type="button" onClick={() => setBankPage((n) => n + 1)} disabled={bankBusy} className="btn btn-outline control-md disabled:opacity-50">
                        {bankBusy ? 'Loading…' : 'Show more'}
                      </button>
                    </li>
                  )}
                </ul>
              </>
            ) : sheet ? (
              <>
                <div className="mb-4 flex flex-wrap items-center gap-3">
                  <button type="button" onClick={() => window.print()} className="btn btn-solid control-md">
                    Print or save as PDF
                  </button>
                  <span className="text-[12.5px]" style={{ color: 'var(--text-faint)' }}>
                    {mode === 'auto' && sheet.questions.length < count
                      ? `Only ${sheet.questions.length} questions for that choice.`
                      : 'Swap or remove any question before you print.'}
                  </span>
                </div>
                <div className="ws-paper elev overflow-hidden rounded-[14px] border" style={{ borderColor: 'var(--border-strong)' }}>
                  <Sheet sheet={sheet} answers={answers} controls={controls} />
                </div>
                {typeof document !== 'undefined' && createPortal(<Sheet sheet={sheet} answers={answers} print />, document.body)}
              </>
            ) : (
              <div className="grid min-h-[320px] place-items-center rounded-[14px] border border-dashed p-8 text-center" style={{ borderColor: 'var(--border-strong)' }}>
                <div className="max-w-sm">
                  <p className="text-[15px] font-semibold">Your worksheet appears here</p>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    A cover with the instructions, the questions with space to answer, and the markscheme on its own pages.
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

export default function WorksheetPage() {
  return (
    <Suspense>
      <Worksheets />
    </Suspense>
  )
}
