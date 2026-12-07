'use client'
import { CURRICULUMS } from '@/lib/catalogue'
import { useState, useEffect } from 'react'
import { CONSENT_TEXT } from '@/lib/consent'
import { getCoverage } from '@/lib/coverage'
import { createClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Select from '@/components/Select'
import Logo from '@/components/Logo'
import { WithBeta } from '@/components/BetaBadge'
import { splitLevel, coursesOf, wholeCourse } from '@/lib/course-levels'
import { getCurrentUser } from '@/lib/auth'
import { realismNote, curriculumOf } from '@/lib/curriculum'
import { claimFreeSubject } from '@/lib/free-claim'
import StartStep from '@/components/onboarding/StartStep'
import { invalidateProfile } from '@/lib/cache'
import { rememberAccountType } from '@/lib/account'
import {
  IB_CORE_SUBJECTS,
  CORE_GRADES,
  coreBonusPoints,
  predictedTotal,
  MAX_TOTAL_POINTS,
  MAX_SUBJECT_POINTS,
} from '@/lib/ib-points'


export default function Onboarding() {
  const [step, setStep] = useState(1)
  // Asked first, even with one curriculum offered: a student on another one
  // should hear that now, not after picking subjects that are not theirs.
  const [curriculum, setCurriculum] = useState('')
  const [gradYear, setGradYear] = useState('')
  const [session, setSession] = useState('')
  // A school or invite code, offered again at the free-subject step: one
  // that opens every subject makes the choice unnecessary.
  const [code, setCode] = useState('')
  const [codeBusy, setCodeBusy] = useState(false)
  const [codeError, setCodeError] = useState('')
  const [selectedSubjects, setSelectedSubjects] = useState([])
  // Courses picked with "Not sure": filed whole (HL holds all of SL) and
  // shown with no level, until the student knows which they take.
  const [undecided, setUndecided] = useState([])
  // Teachers use it for their own teaching (lib/account.js): subjects are
  // whole courses, and there are no grades or exam session to ask for.
  const [teacher, setTeacher] = useState(false)
  const shown = (s) => (undecided.includes(s) ? splitLevel(s).base : s)
  const [targetGrades, setTargetGrades] = useState({})
  // The grade predicted now, where the student has one. Optional.
  const [predictedGrades, setPredictedGrades] = useState({})
  const [loading, setLoading] = useState(false)
  // Groups open in the picker. Several can be open, and none closes by
  // itself: picking one subject used to fold the group and jump on, which
  // lost anyone taking two from the same group.
  const [openGroups, setOpenGroups] = useState(() => new Set([0]))
  const [subjectQuery, setSubjectQuery] = useState('')
  const [freePick, setFreePick] = useState('')
  const [savingPick, setSavingPick] = useState(false)
  const [pickError, setPickError] = useState('')
  // Who this is about to be saved against, and whether that account is already
  // set up. Both are read once on arrival.
  const [account, setAccount] = useState(null)
  // Consent, for anyone who did not give it on the sign-up form — which is
  // everybody who came in through Google.
  const [needsConsent, setNeedsConsent] = useState(false)
  const [guardianOk, setGuardianOk] = useState(false)
  const [termsOk, setTermsOk] = useState(false)
  const [alreadySetUp, setAlreadySetUp] = useState(false)
  // Changing subjects later (?edit=subjects from Profile): the same picker,
  // with the free subject held in place and no free-subject step after.
  const [editing, setEditing] = useState(false)
  const [keepFree, setKeepFree] = useState('')
  const [skipFreePick, setSkipFreePick] = useState(false)
  const [checking, setChecking] = useState(true)
  // How much of each subject has questions in it, so nobody picks four empty
  // ones without being told.
  const [coverage, setCoverage] = useState({})
  const router = useRouter()
  const supabase = createClient()

  const currentCurriculum = CURRICULUMS[curriculum]

  // Up to six for the Diploma, and no rules about which groups they come
  // from. Not every IB subject is here yet, so a student takes the ones that
  // are; and plenty of real timetables break the standard pattern anyway.
  const subjectsValid = selectedSubjects.length > 0

  /**
   * Choosing a course, then choosing its level.
   *
   * The list used to be "Biology HL" and "Biology SL" as two unrelated
   * entries, so a student scanning for their subject read the same word
   * twice and had to know which of the two they were before they could find
   * either. Now the course is the choice, and the level is the question that
   * follows it — including the honest answer, which for a lot of people in
   * their first week is that nobody has told them yet.
   */
  const [levelFor, setLevelFor] = useState(null)

  const toggleSubject = (subject) => {
    // A free account's free subject stays on its list (the database holds
    // the same rule), or removing it would hand the free place to another.
    if (editing && keepFree && subject === keepFree && selectedSubjects.includes(subject)) return
    if (selectedSubjects.includes(subject)) {
      setSelectedSubjects(selectedSubjects.filter(s => s !== subject))
      setUndecided((u) => u.filter((s) => s !== subject))
      const newGrades = {...targetGrades}
      delete newGrades[subject]
      setTargetGrades(newGrades)
    } else if (!currentCurriculum || selectedSubjects.length < maxSubjects) {
      setSelectedSubjects([...selectedSubjects, subject])
    }
  }

  const pickLevel = (full, unsure = false) => {
    toggleSubject(full)
    setUndecided((u) => (unsure ? [...u.filter((s) => s !== full), full] : u.filter((s) => s !== full)))
    setLevelFor(null)
  }

  const setGrade = (subject, grade) => {
    setTargetGrades({...targetGrades, [subject]: grade})
  }
  const setPredicted = (subject, grade) => {
    const next = { ...predictedGrades }
    if (grade) next[subject] = grade
    else delete next[subject]
    setPredictedGrades(next)
  }

  const isIB = curriculum === 'IB'
  const coreSubjects = currentCurriculum?.core || []

  // IB needs a grade for each chosen subject plus TOK and EE; other curricula
  // only need one per chosen subject.
  const ibTotal = predictedTotal(targetGrades, selectedSubjects)
  // A teacher is an adult: no parent's permission, only the terms.
  const consentComplete = !needsConsent || ((teacher || guardianOk) && termsOk)
  // Teachers choose the few subjects they teach; students up to the course's limit.
  const maxSubjects = teacher ? 3 : currentCurriculum?.maxSubjects || 6

  // Targets are optional: any, all or none of them. Skipping says so on the button.
  const anyTargets = Object.values(targetGrades).some(Boolean)

  /**
   * Whose account is this?
   *
   * Onboarding used to write to whatever session happened to be live, without
   * ever checking whether that account was already set up. On a shared device
   * that is how one student's answers replaced another's: the friend signed
   * up, the browser was still signed in as the first student, and onboarding
   * saved the friend's subjects onto the first student's profile.
   *
   * Signing out before a sign-up stops that starting. This stops it finishing.
   */
  useEffect(() => {
    let cancelled = false
    async function check() {
      const user = await getCurrentUser(supabase)
      if (cancelled) return
      if (!user) {
        router.push('/login')
        return
      }
      const { data: profile } = await supabase
        .from('profiles')
        .select('subjects, curriculum, grad_year, exam_session, target_grades, predicted_grades, free_subject, plan, is_admin, access_expires_at')
        .eq('id', user.id)
        .maybeSingle()
      if (cancelled) return
      const subjects = Array.isArray(profile?.subjects) ? profile.subjects : []

      // Set up is not the same as used. A student who picked wrong two minutes
      // ago has nothing filed under those subjects, and the database will let
      // them change the list; refusing here would be the app being stricter
      // than the rule it is enforcing.
      const [{ count: progressCount }, { count: attemptCount }] = await Promise.all([
        supabase
          .from('progress')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id),
        supabase
          .from('quiz_attempts')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id),
      ])
      const hasWork = (progressCount || 0) > 0 || (attemptCount || 0) > 0
      // Google never showed the boxes, so ask here. The metadata is only set by
      // the e-mail form, which records the wording as it goes.
      // A teacher who signed up by e-mail agreed to the terms there.
      setNeedsConsent(!user.user_metadata?.guardian_consent_text && !user.user_metadata?.terms_agreed_at)
      // Student or teacher, as chosen on the sign-up page (by e-mail it is on
      // the account; through Google it was kept on this device). An existing
      // profile's own answer, read below, wins.
      let signedUpAs = user.user_metadata?.account_type
      try {
        signedUpAs = signedUpAs || localStorage.getItem('psy:signup-as')
      } catch {
        // nothing kept
      }
      if (signedUpAs === 'teacher') setTeacher(true)
      setAccount({ email: user.email, id: user.id })
      const edit = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('edit') === 'subjects'
      const everything =
        profile?.is_admin || ['basic', 'premium'].includes(profile?.plan) || (profile?.access_expires_at && new Date(profile.access_expires_at) > new Date())
      setAlreadySetUp(subjects.length > 0 && hasWork && !edit)
      // Coming back to change the list: start on the subjects rather than on
      // the curriculum, with the old choices in place.
      if (subjects.length > 0 && (!hasWork || edit)) {
        setEditing(edit)
        setKeepFree(everything ? '' : profile.free_subject || '')
        setSkipFreePick(Boolean(everything || profile.free_subject))
        setCurriculum(profile.curriculum || '')
        setGradYear(profile.grad_year ? String(profile.grad_year) : '')
        setSession(profile.exam_session || '')
        setSelectedSubjects(subjects.filter((s) => !IB_CORE_SUBJECTS.includes(s)))
        // Each read on its own, so a database without the column yet still loads.
        supabase
          .from('profiles')
          .select('account_type')
          .eq('id', user.id)
          .maybeSingle()
          .then(({ data }) => !cancelled && setTeacher(data?.account_type === 'teacher'))
        supabase
          .from('profiles')
          .select('undecided_levels')
          .eq('id', user.id)
          .maybeSingle()
          .then(({ data }) => !cancelled && Array.isArray(data?.undecided_levels) && setUndecided(data.undecided_levels.filter((s) => subjects.includes(s))))
        setTargetGrades(profile.target_grades || {})
        setPredictedGrades(profile.predicted_grades || {})
        setStep(2)
      }
      setChecking(false)
    }
    check()
    return () => {
      cancelled = true
    }
  }, [router, supabase])

  useEffect(() => {
    let cancelled = false
    getCoverage(supabase).then((c) => {
      if (!cancelled) setCoverage(c)
    })
    return () => {
      cancelled = true
    }
  }, [supabase])

  const startOver = async () => {
    await supabase.auth.signOut()
    router.push('/signup')
  }

  const handleFinish = async () => {
    setLoading(true)
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser()
      if (userError || !user) {
        router.push('/login')
        return
      }
      // Checked again at the moment of writing, not only on arrival: a sign-in
      // in another tab can change who this session belongs to while the form
      // is being filled in.
      if (account && user.id !== account.id) {
        setLoading(false)
        setAccount({ email: user.email, id: user.id })
        setAlreadySetUp(true)
        return
      }
      
      // The IB core is part of every Diploma, so it is appended rather than chosen.
      const coreSubjects = currentCurriculum?.core || []
      const allSubjects = [...selectedSubjects, ...coreSubjects]

      // Changing subjects later touches only the subject fields, never the
      // name or the consent record.
      const levels = undecided.filter((s) => allSubjects.includes(s))
      const save = (extra) => editing
        ? supabase
            .from('profiles')
            .update({ curriculum, grad_year: gradYear, exam_session: session || null, subjects: allSubjects, target_grades: targetGrades, predicted_grades: predictedGrades, ...extra, updated_at: new Date().toISOString() })
            .eq('id', user.id)
        : supabase.from('profiles').upsert({
        id: user.id,
        full_name: user.user_metadata?.full_name || user.user_metadata?.name || null,
        // Carried from the sign-up form so the record sits on the profile, with
        // the wording that was actually agreed to rather than a bare boolean.
        // Recorded with the wording that was actually agreed to, on whichever
        // screen agreed to it. Stamping a timestamp with no text — which is
        // what this did for every Google account — records a consent nobody
        // was ever shown.
        // A parent's permission is a student's record; a teacher gives none.
        guardian_consent_at: teacher ? null : user.user_metadata?.guardian_consent_at || new Date().toISOString(),
        guardian_consent_text: teacher ? null : user.user_metadata?.guardian_consent_text || (needsConsent ? CONSENT_TEXT.en : null),
        curriculum,
        grad_year: gradYear,
        exam_session: session || null,
        subjects: allSubjects,
        target_grades: targetGrades,
        predicted_grades: predictedGrades,
        ...extra,
        updated_at: new Date().toISOString()
      })
      let { error } = await save({ undecided_levels: levels, account_type: teacher ? 'teacher' : 'student' })
      // Before 112 and 113 are applied those columns are not there: save the
      // rest rather than nothing.
      if (error && /undecided_levels|account_type/.test(error.message || '')) ({ error } = await save({}))

      if (!error) {
        rememberAccountType(teacher ? 'teacher' : 'student')
        try {
          localStorage.removeItem('psy:signup-as')
        } catch {
          // nothing kept
        }
      }
      if (error) {
        console.error('Profile save error:', error)
        setLoading(false)
        return
      }

      // Apply a school code entered at signup. The server decides entitlement,
      // checks the email domain and counts the seat, so nothing is self-granted.
      const code = user.user_metadata?.school_code
      let unlocked = false
      if (code) {
        const { data: result } = await supabase.rpc('redeem_access_code', { p_code: code })
        unlocked = !!result?.ok
      }

      // Premium accounts have every subject, so there is nothing to choose.
      // Free accounts pick their one subject here rather than later, because
      // picking later means picking repeatedly.
      if (unlocked) {
        router.push('/dashboard')
        return
      }

      // A list being changed already has its free subject (or needs none).
      if (skipFreePick || teacher) {
        invalidateProfile(user.id)
        router.push(editing ? '/dashboard/profile' : '/dashboard')
        return
      }

      setFreePick(selectedSubjects[0] || '')
      setLoading(false)
      setStep(4)
    } catch (err) {
      console.error(err)
      setLoading(false)
    }
  }

  const applyCode = async (e) => {
    e.preventDefault()
    if (!code.trim() || codeBusy) return
    setCodeBusy(true)
    setCodeError('')
    const user = await getCurrentUser(supabase)
    const { data, error } = await supabase.rpc('redeem_access_code', { p_code: code.trim() })
    if (error || !data?.ok) {
      setCodeBusy(false)
      setCodeError(data?.error || 'That code did not work. Check it and try again.')
      return
    }
    if (user) invalidateProfile(user.id)
    router.push('/dashboard')
  }

  const saveFreeSubject = async () => {
    if (savingPick || !freePick) return
    setSavingPick(true)
    const user = await getCurrentUser(supabase)
    if (!user) {
      router.push('/login')
      return
    }
    // Chosen once, through the claim that also checks this is not a second
    // free account for the same person (lib/free-claim.js).
    setPickError('')
    const res = await claimFreeSubject(supabase, freePick)
    if (!res.ok && res.reason !== 'already') {
      setPickError(res.error)
      setSavingPick(false)
      return
    }
    invalidateProfile(user.id)
    router.push('/dashboard')
  }

  const frame = (children) => (
    <main className="page ground px-5 py-10 md:px-6 md:py-16">
      <div className="mx-auto max-w-2xl">
        <div className="mb-12 flex justify-center">
          <Link href="/">
            <WithBeta square><Logo width={320} height={96} priority className="h-auto w-[240px] md:w-[280px]" /></WithBeta>
          </Link>
        </div>
        {children}
      </div>
    </main>
  )

  if (checking) {
    return frame(
      <span className="sr-only" role="status" aria-live="polite">
        Checking your account
      </span>
    )
  }

  /**
   * This account is already set up, so nothing here is going to be saved over
   * it. Filling the form in again is how somebody else's subjects replaced a
   * real student's, and the fix is to say plainly whose account this is before
   * a single question is asked.
   */
  if (alreadySetUp) {
    return frame(
      <div className="text-center">
        <p
          className="text-[10.5px] font-semibold uppercase tracking-[0.16em]"
          style={{ color: 'var(--text-faint)' }}
        >
          Already set up
        </p>
        <h1 className="mt-3 text-[clamp(1.5rem,3.4vw,2.1rem)] font-semibold leading-tight tracking-[-0.03em]">
          You are signed in as {account?.email}
        </h1>
        <p
          className="mx-auto mt-4 max-w-md text-[14.5px] leading-relaxed"
          style={{ color: 'var(--text-muted)' }}
        >
              This account is already set up, so nothing here will overwrite it. Somebody else on this device should start a new account.
        </p>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <Link href="/dashboard" className="btn btn-solid control-md">
            Go to my dashboard
          </Link>
          <button onClick={startOver} className="btn btn-outline control-md">
            This is not me, make a new account
          </button>
        </div>
        <p className="mt-8 text-[13px]" style={{ color: 'var(--text-faint)' }}>
          Want different subjects?{' '}
          <Link href="/onboarding?edit=subjects" className="font-medium underline underline-offset-2">
            Change them here
          </Link>
          .
        </p>
      </div>
    )
  }

  return (
    <main className="page ground px-5 py-10 md:px-6 md:py-16">
      <div className="mx-auto max-w-2xl">
        <div className="mb-12 flex justify-center">
          <Link href="/">
            <WithBeta square><Logo width={320} height={96} priority className="h-auto w-[240px] md:w-[280px]" /></WithBeta>
          </Link>
        </div>

        {/* Whose account this is, said out loud before any of it is filled in. */}
        {account?.email && (
          /* This was 12.5px of grey, centred, and it got missed — which is
             how somebody signed up a second account, was sent here because
             the new one had no profile, and filled in their subjects again
             believing they were on their first account. Whose account this
             is has to be readable from across the room, because everything
             below gets filed under it. */
          <div
            className="elev mb-8 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border px-4 py-3"
            style={{ borderColor: 'var(--border-strong)', background: 'var(--surface)' }}
          >
            <p className="text-[13.5px]">
              <span style={{ color: 'var(--text-muted)' }}>Setting up </span>
              <span className="font-semibold">{account.email}</span>
            </p>
            <button onClick={startOver} className="btn btn-outline control-sm">
              Not you? Sign out
            </button>
          </div>
        )}

        {/* Where you are. A rail rather than four discs: the numbers were
            decoration, and the only thing worth reading is which part you are
            on and how much is left. */}
        <div className="mb-12">
          <div className="flex gap-1.5">
            {[1, 2, 3, 4].map((n) => (
              <span
                key={n}
                className="h-1 flex-1 rounded-full transition-colors duration-300"
                style={{ background: step >= n ? 'var(--brand)' : 'var(--border-strong)' }}
              />
            ))}
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <p
              className="text-[10.5px] font-semibold uppercase tracking-[0.16em]"
              style={{ color: 'var(--text-faint)' }}
            >
              {['Setup', 'Subjects', 'Goals', 'Start'][step - 1]}
            </p>
            <p className="text-[12px] tabular-nums" style={{ color: 'var(--text-faint)' }}>
              Step {step} of 4
            </p>
          </div>
        </div>

        {/* Keyed on the step, so moving between them remounts the panel and
            the entrance plays again instead of the content swapping in place. */}
        <div key={step} className="step-enter">
        {/* Step 1, Curriculum and year */}
        {step === 1 && (
          <div
            className="rounded-[14px] border p-6 md:p-9"
            style={{ borderColor: 'var(--border-strong)', background: 'var(--surface)' }}
          >
            <h1 className="text-[clamp(1.5rem,3vw,1.9rem)] font-semibold leading-[1.15] tracking-[-0.03em]">
              Let&rsquo;s set up your profile
            </h1>
            <p className="mb-9 mt-3 text-[14.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Tell us about your curriculum so we can map your exact syllabus.
            </p>

            <StartStep
              curriculum={curriculum}
              offered={Boolean(currentCurriculum)}
              gradYear={gradYear}
              session={session}
              email={account?.email}
              teacher={teacher}
              onTeacher={(t) => {
                setTeacher(t)
                // A teacher takes whole courses: what was picked by level goes.
                setSelectedSubjects([])
                setUndecided([])
                setTargetGrades({})
              }}
              onCurriculum={(c) => {
                setCurriculum(c)
                setSelectedSubjects([])
                setUndecided([])
                setTargetGrades({})
              }}
              onYear={(year, first) => {
                setGradYear(year)
                setSession(first)
              }}
              onSession={setSession}
              onWaitlist={async (message) => {
                const { error } = await supabase.from('feedback').insert({ user_id: account?.id, kind: 'waitlist', message, path: '/onboarding' })
                return !error
              }}
              onContinue={() => setStep(2)}
            />
          </div>
        )}

        {/* Step 2, Subject selection by group */}
        {step === 2 && currentCurriculum && (
          <div
            className="rounded-[14px] border p-6 md:p-9"
            style={{ borderColor: 'var(--border-strong)', background: 'var(--surface)' }}
          >
            <h1 className="text-[clamp(1.5rem,3vw,1.9rem)] font-semibold leading-[1.15] tracking-[-0.03em]">
              {teacher ? 'The subjects you teach' : 'Select your subjects'}
            </h1>
            <p className="mt-3 text-[14.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {teacher && 'Each one is the whole course, every level, with the higher-level parts marked.'}
              {!teacher && curriculum === 'IB' && 'Pick the subjects you take, up to six. Not every IB subject is here yet, so add the ones that are. Theory of Knowledge and the Extended Essay are added for you.'}
              {!teacher && curriculum === 'AP' && 'Select the AP courses you are taking.'}
              {!teacher && curriculum === 'A-Level' && 'Most students take 3-4 A-Level subjects.'}
            </p>
            {/* Said before the choice, not after it — but once, in a line.
                Two paragraphs of warning before anybody has chosen anything
                is a wall, and a wall is what people click past. */}
            <p className="mt-4 text-[13.5px] leading-relaxed" style={{ color: 'var(--text-body)' }}>
              {editing ? (
                <>
                  <strong className="font-semibold">Your work stays with each subject.</strong> Remove one and
                  its progress is hidden; add it back and it all returns.{keepFree ? ` ${keepFree} is your free subject, so it stays.` : ''}
                </>
              ) : (
                <>
                  {teacher ? (
                    <>
                      <strong className="font-semibold">Choose the subjects you teach, up to three.</strong> They all open in
                      full, and you can change them later in Profile.
                    </>
                  ) : (
                    <>
                      <strong className="font-semibold">Choose the subjects you actually take.</strong> You can change
                      them later in Profile; your progress stays filed under each one.
                    </>
                  )}
                </>
              )}
            </p>

            {/* The count, as a row of slots that fill up. A student can see
                how many are left without reading a fraction. */}
            <div className="mb-8 mt-6 flex items-center gap-3">
              <div className="flex gap-1.5">
                {Array.from({ length: maxSubjects }, (_, i) => (
                  <span
                    key={i}
                    className="h-1.5 w-7 rounded-full transition-colors duration-300"
                    style={{
                      background:
                        i < selectedSubjects.length ? 'var(--brand)' : 'var(--border-strong)',
                    }}
                  />
                ))}
              </div>
              <span className="text-[12.5px] font-semibold tabular-nums" style={{ color: 'var(--brand)' }}>
                {selectedSubjects.length} of {maxSubjects}
              </span>
            </div>

            {/* Your picks, removable, so nothing chosen is ever out of sight. */}
            {selectedSubjects.length > 0 && (
              <div className="mb-5 flex flex-wrap gap-1.5">
                {selectedSubjects.map((s) => {
                  const locked = editing && keepFree && s === keepFree
                  return (
                    <span key={s} className="inline-flex items-center gap-1.5 rounded-full py-1 pl-3 pr-1.5 text-[12.5px] font-medium" style={{ background: 'var(--brand-tint)', color: 'var(--text)' }}>
                      {shown(s)}
                      {!locked && (
                        <button type="button" onClick={() => toggleSubject(s)} aria-label={`Remove ${s}`} className="flex h-5 w-5 items-center justify-center rounded-full text-[13px] leading-none transition-colors hover:bg-[var(--surface)]" style={{ color: 'var(--text-muted)' }}>
                          ×
                        </button>
                      )}
                    </span>
                  )
                })}
              </div>
            )}

            <input
              value={subjectQuery}
              onChange={(e) => setSubjectQuery(e.target.value)}
              placeholder="Search for a subject"
              aria-label="Search for a subject"
              className="input mb-4 h-11 rounded-full px-4 text-[16px] sm:text-[14px]"
            />

            {/* Every group in view, its subjects as pills. Tap to pick; a
                course offered at two levels asks which, right in the pill. */}
            <div className="mb-8 flex flex-col gap-6">
              {currentCurriculum.groups.map((group, gi) => {
                const chosenHere = selectedSubjects.filter((s) => group.subjects.includes(s))
                const q = subjectQuery.trim().toLowerCase()
                const all = coursesOf(group.subjects).filter((c) => !q || c.base.toLowerCase().includes(q))
                if (q && !all.length) return null
                const LIMIT = 12
                const showAll = Boolean(q) || openGroups.has(gi) || all.length <= LIMIT + 2
                const courses = showAll ? all : all.slice(0, LIMIT)
                return (
                  <section key={gi}>
                    <div className="mb-2.5 flex items-baseline justify-between gap-3">
                      <h2 className="text-[13px] font-semibold" style={{ color: 'var(--text)' }}>
                        {group.name}
                      </h2>
                      {chosenHere.length > 0 && (
                        <span className="text-[11.5px] font-semibold tabular-nums" style={{ color: 'var(--brand)' }}>
                          {chosenHere.length} chosen
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {courses.map((course) => {
                        const chosen = [course.only, ...Object.values(course.levels)].find((f) => f && selectedSubjects.includes(f))
                        const levels = Object.keys(course.levels)
                        const single = course.only || (levels.length === 1 ? course.levels[levels[0]] : null)
                        const asking = levelFor === course.base && !chosen && !single
                        const level = chosen && undecided.includes(chosen) ? null : splitLevel(chosen || '').level
                        if (asking) {
                          return (
                            <span key={course.base} className="pop-enter inline-flex items-center gap-1 rounded-full border py-1 pl-3.5 pr-1 text-[13px] font-medium" style={{ borderColor: 'var(--brand)', background: 'var(--surface)' }}>
                              {course.base}
                              <span className="ml-1.5 flex gap-1">
                                {levels.map((lv) => (
                                  <button key={lv} type="button" onClick={() => pickLevel(course.levels[lv])} className="rounded-full px-2.5 py-1 text-[11.5px] font-bold transition-colors" style={{ background: 'var(--brand)', color: '#fff' }}>
                                    {lv}
                                  </button>
                                ))}
                                <button type="button" onClick={() => pickLevel(wholeCourse(course), true)} className="rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition-colors hover:bg-[var(--surface-sunken)]" style={{ color: 'var(--text-muted)' }}>
                                  Not sure
                                </button>
                                <button type="button" onClick={() => setLevelFor(null)} aria-label="Cancel" className="flex h-7 w-7 items-center justify-center rounded-full text-[14px] transition-colors hover:bg-[var(--surface-sunken)]" style={{ color: 'var(--text-faint)' }}>
                                  ×
                                </button>
                              </span>
                            </span>
                          )
                        }
                        return (
                          <button
                            key={course.base}
                            type="button"
                            onClick={() => {
                              if (chosen) toggleSubject(chosen)
                              else if (single) toggleSubject(single)
                              else if (teacher) pickLevel(wholeCourse(course), true)
                              else setLevelFor(course.base)
                            }}
                            aria-pressed={!!chosen}
                            className="press inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-medium transition-colors duration-150"
                            style={
                              chosen
                                ? { borderColor: 'var(--brand)', background: 'var(--brand)', color: '#fff' }
                                : { borderColor: 'var(--border-strong)', background: 'var(--surface)', color: 'var(--text-body)' }
                            }
                          >
                            {chosen && (
                              <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="m2.5 6.5 2.5 2.5 4.5-5" />
                              </svg>
                            )}
                            {course.base}
                            {(level || (!chosen && splitLevel(single || '').level)) && (
                              <span className="text-[11px] font-bold" style={{ opacity: chosen ? 0.9 : 0.55 }}>
                                {level || splitLevel(single).level}
                              </span>
                            )}
                            {chosen && undecided.includes(chosen) && (
                              <span className="text-[11px] font-semibold" style={{ opacity: 0.85 }}>
                                Whole course
                              </span>
                            )}
                          </button>
                        )
                      })}
                      {!showAll && (
                        <button
                          type="button"
                          onClick={() => setOpenGroups((prev) => new Set(prev).add(gi))}
                          className="rounded-full px-3.5 py-2 text-[13px] font-semibold transition-colors hover:bg-[var(--surface-sunken)]"
                          style={{ color: 'var(--brand)' }}
                        >
                          Show all {all.length}
                        </button>
                      )}
                    </div>
                  </section>
                )
              })}
            </div>

            {/* The DP core is compulsory, so it is shown as included rather than offered. */}
            {isIB && coreSubjects.length > 0 && (
              <div className="mb-7 border-t pt-5" style={{ borderColor: 'var(--border)' }}>
                <p className="text-[14px] font-medium">Included automatically</p>
                <p className="mb-4 mt-1.5 text-[12.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Added for you. TOK and the EE are worth up to 3 points.
                </p>
                <div className="flex flex-wrap gap-2">
                  {coreSubjects.map((s) => (
                    <span key={s} className="chip">{s}</span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex gap-3">
              <button onClick={() => setStep(1)} className="btn btn-quiet control-md px-6">
                Back
              </button>
              <button
                onClick={() => setStep(3)}
                disabled={!subjectsValid}
                className="btn btn-solid control-lg flex-1 text-base">
                Continue
              </button>
            </div>
          </div>
        )}

        {/* Step 3, Target grades */}
        {step === 3 && currentCurriculum && (
          <div
            className="rounded-[14px] border p-6 md:p-9"
            style={{ borderColor: 'var(--border-strong)', background: 'var(--surface)' }}
          >
            <h1 className="text-[clamp(1.5rem,3vw,1.9rem)] font-semibold leading-[1.15] tracking-[-0.03em]">
              {teacher ? 'Almost done' : 'Set your target grades'}
            </h1>
            <p className="mb-8 mt-3 text-[14.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {teacher
                ? 'Your account is just for you: it is not linked to any student, and no student’s results are shared with it.'
                : 'Where you honestly intend to land. Raise them whenever you get there. Optional: skip any you have not decided.'}
            </p>

            {!teacher && (<>

            {/* What the two numbers are, said once, quietly, then as the
                column heads above the boxes. */}
            <p className="-mt-4 mb-5 text-[12.5px] leading-relaxed" style={{ color: 'oklch(0.8 0.09 85)' }}>
              The grade you are predicted now, if your school has given you one, and the grade you are aiming for.
            </p>
            <div className="flex items-center justify-end gap-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--text-faint)' }}>
              <span className="w-[5.75rem] text-center">Predicted</span>
              <span className="w-[14px]" />
              <span className="w-[5.75rem] text-center">Target</span>
            </div>
            <div className="mb-6 flex flex-col">
              {[...selectedSubjects, ...(isIB ? ['Theory of Knowledge', 'Extended Essay'] : [])].map((subject) => {
                const core = subject === 'Theory of Knowledge' || subject === 'Extended Essay'
                const grades = core ? CORE_GRADES : currentCurriculum.grades
                return (
                  <div key={subject} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-b py-3.5" style={{ borderColor: 'var(--border)' }}>
                    <p className="min-w-[9rem] flex-1 text-[14px] font-medium">
                      {shown(subject)}
                      {core && (
                        <span className="ml-2 text-[12px] font-normal" style={{ color: 'var(--text-faint)' }}>
                          A–E
                        </span>
                      )}
                    </p>
                    <div className="flex items-center gap-2">
                      <Select
                        value={predictedGrades[subject] || ''}
                        onChange={(e) => setPredicted(subject, e.target.value)}
                        aria-label={`${subject}: predicted now`}
                        className="h-10 w-[5.75rem] rounded-full border pl-3.5 pr-1.5 text-[13.5px] font-semibold tabular-nums"
                        style={{ borderColor: 'var(--border-strong)', color: predictedGrades[subject] && predictedGrades[subject] !== 'none' ? 'var(--text)' : 'var(--text-faint)' }}
                      >
                        <option value="">—</option>
                        {/* Most students have no predicted grade yet: an answer, not a blank. */}
                        <option value="none">None</option>
                        {[...grades].reverse().map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </Select>
                      <svg width="14" height="14" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ color: 'var(--text-faint)' }}>
                        <path d="m4.5 2.5 3.5 3.5-3.5 3.5" />
                      </svg>
                      <Select
                        value={targetGrades[subject] || ''}
                        onChange={(e) => setGrade(subject, e.target.value)}
                        aria-label={`${subject}: target`}
                        className="h-10 w-[5.75rem] rounded-full border pl-3.5 pr-1.5 text-[13.5px] font-semibold tabular-nums"
                        style={{ borderColor: targetGrades[subject] ? 'var(--brand)' : 'var(--border-strong)', background: targetGrades[subject] ? 'var(--brand-tint)' : 'transparent', color: targetGrades[subject] ? 'var(--text)' : 'var(--text-faint)' }}
                      >
                        <option value="">—</option>
                        {[...grades].reverse().map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Live Diploma total */}
            {isIB && (
              <div className="mb-9 border-t pt-6" style={{ borderColor: 'var(--border)' }}>
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-[14px] font-medium">Target Diploma total</span>
                  <span
                    className="text-[30px] font-semibold leading-none tracking-[-0.028em] tabular-nums"
                    style={{ color: 'var(--brand)' }}
                  >
                    {ibTotal.total}
                    <span className="text-[14px] font-normal" style={{ color: 'var(--text-faint)' }}>
                      /{MAX_TOTAL_POINTS}
                    </span>
                  </span>
                </div>
                <p className="mt-3 text-[12.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {ibTotal.subjectPoints} from {ibTotal.gradedCount} subject
                  {ibTotal.gradedCount === 1 ? '' : 's'}
                  {typeof ibTotal.bonus === 'number'
                    ? ` plus ${ibTotal.bonus} core bonus point${ibTotal.bonus === 1 ? '' : 's'}`
                    : ibTotal.failing
                      ? '. An E in TOK or the EE fails the Diploma.'
                      : '. Set TOK and EE to see your bonus points.'}
                </p>
                {/* The two caveats worth making, and only when they apply:
                    one about aiming high, one about what this number is. */}
                <details className="mt-3">
                  <summary className="cursor-pointer text-[12px]" style={{ color: 'var(--text-faint)' }}>
                    What this number is
                  </summary>
                  <p className="mt-2 text-[12.5px] leading-relaxed" style={{ color: 'var(--text-faint)' }}>
                    A target, not a prediction. Your dashboard predicts the {MAX_SUBJECT_POINTS}
                    {' '}points it can measure from quizzes; TOK and the EE arrive when that
                    coursework is marked. {realismNote({ curriculum })}
                  </p>
                </details>
              </div>
            )}

            </>)}

            {/* The consent that the sign-up form asks for, for the people who
                never saw that form. It is the last thing before the account
                starts being used, and it is recorded with its wording. */}
            {needsConsent && (
              <div
                className="mb-7 border-t pt-6"
                style={{ borderColor: 'var(--border)' }}
              >
                {!teacher && (
                <label className="flex cursor-pointer items-start gap-2.5 py-2.5">
                  <input
                    type="checkbox"
                    checked={guardianOk}
                    onChange={(e) => setGuardianOk(e.target.checked)}
                    className="mt-[1px] h-[15px] w-[15px] shrink-0 accent-[var(--brand)]"
                  />
                  <span className="text-[12px] leading-[1.55]" style={{ color: 'var(--text-muted)' }}>
                    {CONSENT_TEXT.en}
                  </span>
                </label>
                )}
                <label className={`flex cursor-pointer items-start gap-2.5 py-2.5 ${teacher ? '' : 'border-t'}`} style={{ borderColor: 'var(--border)' }}>
                  <input
                    type="checkbox"
                    checked={termsOk}
                    onChange={(e) => setTermsOk(e.target.checked)}
                    className="mt-[1px] h-[15px] w-[15px] shrink-0 accent-[var(--brand)]"
                  />
                  <span className="text-[12px] leading-[1.55]" style={{ color: 'var(--text-muted)' }}>
                    I agree to the{' '}
                    <Link href="/terms" className="underline" style={{ color: 'var(--brand)' }}>
                      Terms
                    </Link>
                    ,{' '}
                    <Link href="/privacy" className="underline" style={{ color: 'var(--brand)' }}>
                      Privacy Policy
                    </Link>{' '}
                    and{' '}
                    <Link href="/cookies" className="underline" style={{ color: 'var(--brand)' }}>
                      Cookie Policy
                    </Link>
                    .
                  </span>
                </label>
              </div>
            )}

            <div className="flex gap-3">
              <button onClick={() => setStep(2)} className="btn btn-quiet control-md px-6">
                Back
              </button>
              <button
                onClick={handleFinish}
                disabled={loading || !consentComplete}
                className="btn btn-solid control-lg flex-1 text-base">
                {loading ? 'Setting up…' : anyTargets || teacher ? 'Continue' : 'Skip for now'}
              </button>
            </div>
          </div>
        )}

        {/* Step 4, the one subject a free account starts with */}
        {step === 4 && (
          <div
            className="rounded-[14px] border p-6 md:p-9"
            style={{ borderColor: 'var(--border-strong)', background: 'var(--surface)' }}
          >
            <h1 className="text-[clamp(1.5rem,3vw,1.9rem)] font-semibold leading-[1.15] tracking-[-0.03em]">
              Which subject do you want to start with?
            </h1>
            <p className="mb-8 mt-3 text-[14.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              One subject, completely: every topic, every quiz, its own plan. Pick the one you are actually revising. You can switch it to another of your subjects up to five times, and your progress in each is kept.
            </p>

            <div className="flex flex-col gap-2 mb-6">
              {selectedSubjects.map((subject) => (
                <button
                  key={subject}
                  onClick={() => setFreePick(subject)}
                  aria-pressed={freePick === subject}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors duration-150 ${
                    freePick === subject
                      ? 'border-[var(--brand)] bg-[var(--brand-tint)]'
                      : 'border-[var(--border-strong)] hover:border-[var(--border-hover)]'
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                      freePick === subject ? 'border-[var(--brand)]' : 'border-[var(--border-hover)]'
                    }`}
                  >
                    {freePick === subject && (
                      <span className="h-2 w-2 rounded-full bg-[var(--brand)]" />
                    )}
                  </span>
                  <span className="text-[14.5px] font-medium">{shown(subject)}</span>
                </button>
              ))}
            </div>

            <p className="t-caption mb-5">
              TOK and the EE stay open whatever you pick.
            </p>

            <button
              onClick={saveFreeSubject}
              disabled={savingPick || !freePick}
              className="btn btn-solid control-lg w-full text-base"
            >
              {savingPick ? 'Setting up…' : 'Go to my dashboard'}
            </button>
            {pickError && (
              <p className="mt-3 text-center text-[13px]" role="alert" style={{ color: 'var(--status-weak)' }}>
                {pickError}
              </p>
            )}

            {/* A code instead: it opens every subject, so no choice is needed. */}
            <div className="mt-7 border-t pt-6" style={{ borderColor: 'var(--border)' }}>
              <p className="text-[13.5px] font-medium">Have a code?</p>
              <p className="mt-1 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                A school or invite code opens every subject, so you can skip choosing one.
              </p>
              <form onSubmit={applyCode} className="mt-3 flex gap-2">
                <input
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.toUpperCase())
                    setCodeError('')
                  }}
                  placeholder="Your code"
                  aria-label="Access code"
                  autoComplete="off"
                  className="input h-11 min-w-0 flex-1 text-[16px] uppercase"
                />
                <button type="submit" disabled={codeBusy || !code.trim()} className="btn btn-outline control-md shrink-0">
                  {codeBusy ? 'Checking…' : 'Use code'}
                </button>
              </form>
              {codeError && (
                <p className="mt-2 text-[13px]" role="alert" style={{ color: 'var(--status-weak)' }}>
                  {codeError}
                </p>
              )}
            </div>
          </div>
        )}
        </div>
      </div>
    </main>
  )
}