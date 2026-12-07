'use client'

import { useState, useSyncExternalStore } from 'react'
import { createClient } from '@/lib/supabase'
import { invalidateProfile } from '@/lib/cache'
import { upcomingSessions } from '@/components/onboarding/StartStep'

/**
 * "Your final exams are in May 2028. Right?" once, on the dashboard.
 *
 * Sign-up used to ask for a graduation year, and Grade 12s sitting in May
 * 2027 were filed under 2028, so their plan and countdown ran a year slow.
 * Every account is asked once; the answer is kept on this device, and a
 * change is saved to the profile.
 */

const KEY = (id, s) => `psy:exam-ok:v1:${id}:${s}`
const label = (k) => (k ? `${k.startsWith('N') ? 'November' : 'May'} 20${k.slice(1)}` : '')
const noop = () => () => {}

export default function ExamCheck({ profile, onChange }) {
  const session = profile?.exam_session || (profile?.grad_year ? `M${String(profile.grad_year).slice(2)}` : '')
  const answered = useSyncExternalStore(
    noop,
    () => {
      try {
        return localStorage.getItem(KEY(profile?.id, session)) === '1'
      } catch {
        return true
      }
    },
    () => true
  )
  const [hidden, setHidden] = useState(false)
  const [changing, setChanging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sessions] = useState(() => upcomingSessions())

  if (!profile?.id || answered || hidden) return null

  const keep = (k) => {
    try {
      localStorage.setItem(KEY(profile.id, k), '1')
    } catch {
      // Asked again next time; nothing lost.
    }
    setHidden(true)
  }

  const choose = async (x) => {
    setBusy(true)
    const { error } = await createClient()
      .from('profiles')
      .update({ exam_session: x.key, grad_year: String(x.year) })
      .eq('id', profile.id)
    setBusy(false)
    if (error) return
    invalidateProfile(profile.id)
    keep(x.key)
    onChange?.({ exam_session: x.key, grad_year: String(x.year) })
  }

  const mays = sessions.filter((y) => y.key.startsWith('M'))

  return (
    <section className="mb-8 rounded-[14px] border p-5" style={{ borderColor: 'var(--border-strong)', background: 'var(--surface)' }}>
      {!changing ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-[14px]">
            Your final exams are in <strong>{label(session) || 'a session you have not set'}</strong>. Is that right?
          </p>
          {session && (
            <button type="button" onClick={() => keep(session)} className="btn btn-solid control-sm">
              Yes
            </button>
          )}
          <button type="button" onClick={() => setChanging(true)} className="btn btn-outline control-sm">
            {session ? 'No, change it' : 'Set it'}
          </button>
        </div>
      ) : (
        <>
          <p className="mb-3 text-[14px] font-medium">When do you sit your final exams?</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {sessions.slice(0, 6).map((x) => (
              <button
                key={x.key}
                type="button"
                disabled={busy}
                onClick={() => choose(x)}
                className={`flex flex-col items-center rounded-[14px] border py-2.5 ${x.key === session ? 'chip-active' : 'chip hover:border-border-strong'}`}
              >
                <span className="text-[14px] font-semibold">{x.label}</span>
                <span className="text-[11px] opacity-80">
                  {x.key === mays[0]?.key ? 'Grade 12, DP2' : x.key === mays[1]?.key ? 'Grade 11, DP1' : x.key}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
