'use client'

/**
 * Onboarding, first step: the curriculum, the graduation year and, for the
 * IB, the exam session. Sessions run from now to May four years on.
 *
 * Every curriculum a student might say is on the list. Only the ones with a
 * syllabus here (lib/catalogue.js CURRICULUMS) go on; the others are told so
 * and can ask to hear when theirs arrives, which lands in the feedback inbox
 * as kind 'waitlist'.
 */

import { useState } from 'react'

// Exam sessions from now to May four years on: May (M) or November (N) and
// the year, so N27 is November 2027. A session drops off once its month
// begins, since by then nobody is starting to revise for it.
export function upcomingSessions(now = new Date()) {
  const first = now.getFullYear()
  const last = first + 4
  const out = []
  for (let year = first; year <= last; year++) {
    for (const [k, month, name] of [['M', 4, 'May'], ['N', 10, 'November']]) {
      if (year === last && k === 'N') continue
      if (new Date(year, month, 1) <= now) continue
      out.push({ key: `${k}${String(year).slice(2)}`, label: `${name} ${year}`, year })
    }
  }
  return out
}

// Every curriculum a student might say. Only those in CURRICULUMS have a
// syllabus here; the others are told so and can ask to hear when it arrives.
export const CURRICULUM_CHOICES = ['IB', 'A-Level', 'AP']

export default function StartStep({ curriculum, offered, gradYear, session, email, teacher = false, onTeacher, onCurriculum, onYear, onSession, onWaitlist, onContinue, now }) {
  const [sessions] = useState(() => upcomingSessions(now))
  const [waitlist, setWaitlist] = useState('') // '', 'sending', 'sent', 'error'

  return (
    <>
    {/* Teachers use it for their own teaching; there is no link to students. */}
    {onTeacher && (
      <div className="mb-7">
        <p className="label" id="who-label">
          I am a
        </p>
        <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="who-label">
          {[
            [false, 'Student'],
            [true, 'Teacher'],
          ].map(([t, label]) => (
            <button
              key={label}
              type="button"
              aria-pressed={teacher === t}
              onClick={() => onTeacher(t)}
              className={`rounded-full border py-3 text-[13.5px] font-semibold transition-colors duration-150 ${teacher === t ? 'chip-active' : 'chip hover:border-border-strong'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    )}

    <div className="mb-7">
      <p className="label" id="curriculum-label">
        {teacher ? 'Which curriculum do you teach?' : 'Which curriculum are you studying?'}
      </p>
      <div className="grid grid-cols-3 gap-2" role="group" aria-labelledby="curriculum-label">
        {CURRICULUM_CHOICES.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={curriculum === c}
            onClick={() => {
              if (c === curriculum) return
              onCurriculum(c)
              setWaitlist('')
            }}
            className={`rounded-full border py-3 text-[13.5px] font-semibold transition-colors duration-150 ${curriculum === c ? 'chip-active' : 'chip hover:border-border-strong'}`}
          >
            {c}
          </button>
        ))}
      </div>
    </div>

    {/* The exam session itself, not a graduation year: "the year you
        graduate" read as the end of the school year to some and the start to
        others, and a Grade 12 sitting in May 2027 was filed under 2028. */}
    {curriculum && !teacher && (
      <div className="mb-8 step-enter">
        <p className="label" id="session-label">
          When do you sit your final exams?
        </p>
        <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="session-label">
          {sessions.slice(0, 6).map((x) => {
            const on = session === x.key
            const mays = sessions.filter((y) => y.key.startsWith('M'))
            const hint = x.key === mays[0]?.key ? 'Final year (Grade 12, DP2)' : x.key === mays[1]?.key ? 'First year (Grade 11, DP1)' : x.key.startsWith('N') ? 'November session' : ''
            return (
              <button
                key={x.key}
                type="button"
                aria-pressed={on}
                onClick={() => onYear(String(x.year), x.key)}
                className={`flex flex-col items-center justify-center rounded-[16px] border py-2.5 transition-colors duration-150 ${on ? 'chip-active' : 'chip hover:border-border-strong'}`}
              >
                <span className="text-[15px] font-semibold">{x.label}</span>
                <span className="text-[11.5px] font-normal opacity-80">{hint || x.key}</span>
              </button>
            )
          })}
        </div>
      </div>
    )}

    {curriculum && !offered ? (
      <div className="step-enter rounded-[14px] border p-5" style={{ borderColor: 'var(--border)', background: 'var(--surface-sunken)' }}>
        <p className="text-[14.5px] font-semibold">Psyllabus covers the IB for now</p>
        <p className="mt-1.5 text-[13.5px] leading-relaxed" style={{ color: 'var(--text-body)' }}>
          {curriculum} is not here yet. We can email {email || 'you'} the day it is.
        </p>
        {waitlist === 'sent' ? (
          <p className="mt-4 text-[13.5px] font-medium" role="status" style={{ color: 'var(--brand)' }}>
            Done. We will let you know.
          </p>
        ) : (
          <button
            type="button"
            disabled={(!gradYear && !teacher) || waitlist === 'sending'}
            onClick={async () => {
              setWaitlist('sending')
              const ok = await onWaitlist(teacher ? `Curriculum: ${curriculum}. Teacher.` : `Curriculum: ${curriculum}. Graduating ${gradYear}.`)
              setWaitlist(ok ? 'sent' : 'error')
            }}
            className="btn btn-solid control-md mt-4 w-full"
          >
            {waitlist === 'sending' ? 'Saving…' : gradYear || teacher ? 'Tell me when it is ready' : 'Pick when you sit your exams first'}
          </button>
        )}
        {waitlist === 'error' && (
          <p className="mt-2 text-[12.5px]" style={{ color: 'var(--status-weak)' }}>
            That did not save. Try again.
          </p>
        )}
      </div>
    ) : (
      <button
        onClick={onContinue}
        disabled={!offered || (!teacher && (!gradYear || !session))}
        className="btn btn-solid control-lg w-full text-base">
        Continue
      </button>
    )}
    </>
  )
}
