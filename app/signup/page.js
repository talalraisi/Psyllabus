'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { getAuthCallbackUrl, getCurrentUser } from '@/lib/auth'
import PasswordField from '@/components/PasswordField'
import AuthShell, { OrRule, GoogleButton, SubmitButton } from '@/components/marketing/AuthShell'
import { CONSENT_TEXT } from '@/lib/consent'
import CheckEmail from '@/components/marketing/CheckEmail'

export default function Signup() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [schoolCode, setSchoolCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  // Two separate consents: permission from a guardian, and agreement to the
  // terms. Only the first is a PDPL consent record, and only the first is
  // stored with its wording.
  const [guardianOk, setGuardianOk] = useState(false)
  const [termsOk, setTermsOk] = useState(false)
  // Asked first, before anything else: a teacher's account is set up for
  // teaching (lib/account.js), and a teacher is not asked for a parent's
  // permission.
  const [as, setAs] = useState('student')
  const teacher = as === 'teacher'
  const consented = (teacher || guardianOk) && termsOk
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false)
  /**
   * Whoever is already signed in on this device.
   *
   * Signing up replaces the session without saying so, and the page that
   * follows looks identical whichever account you are in — so somebody who
   * makes a second account while logged in carries on believing they are on
   * their first one. Then the dashboard finds no profile for the new account,
   * sends them to onboarding, and they fill in their subjects again on an
   * account they did not mean to be using. That is exactly what happened
   * here: an account created at 09:11 had a full set of subjects by 09:17.
   *
   * Nothing is blocked. It just has to be said out loud first.
   */
  const [signedInAs, setSignedInAs] = useState(null)
  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    let cancelled = false
    getCurrentUser(createClient()).then((user) => {
      if (!cancelled && user?.email) setSignedInAs(user.email)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const handleSignup = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    // Whoever is signed in on this device is signed out first.
    //
    // signUp does not replace an existing session. With email confirmation on
    // it returns a user and no session at all, so the browser stays logged in
    // as the previous person — and the new account's onboarding then writes
    // its answers onto that person's profile. That is not a theoretical race:
    // it happened, and it replaced a real student's subjects with a friend's.
    await supabase.auth.signOut()

    const { data, error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // The code is carried through so onboarding can redeem it. The server
        // checks the email domain and the seat count, so nothing is self-granted.
        data: teacher
          ? {
              full_name: name,
              school_code: schoolCode.trim().toUpperCase(),
              account_type: 'teacher',
              terms_agreed_at: new Date().toISOString(),
            }
          : {
              full_name: name,
              school_code: schoolCode.trim().toUpperCase(),
              guardian_consent_text: CONSENT_TEXT.en,
              guardian_consent_at: new Date().toISOString(),
            },
        // Where the confirmation link lands. Without this, Supabase sends
        // people to its own domain instead of back here.
        emailRedirectTo: getAuthCallbackUrl('/onboarding'),
      },
    })

    if (authError) {
      setError(authError.message)
      setLoading(false)
      return
    }

    // With email confirmation switched on, signUp returns a user but no
    // session. Pushing to /onboarding then bounces straight back to /login,
    // which reads as the sign-up having silently failed.
    if (data.user && !data.session) {
      setAwaitingConfirmation(true)
      setLoading(false)
      return
    }

    if (data.session) {
      router.push('/onboarding')
    }
  }

  // Returns what went wrong, or nothing; CheckEmail shows it.
  const resendConfirmation = async () => {
    const { error: resendError } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo: getAuthCallbackUrl('/onboarding') },
    })
    return resendError?.message || null
  }

  const handleGoogleSignup = async () => {
    // Google does not ask for the boxes first.
    //
    // Making somebody read and tick two consents before they can press a
    // one-press sign-in is friction in front of the cheapest path in, and it
    // put the legal text in the worst possible place: ahead of any reason to
    // care. It is asked for in onboarding instead, before the account can be
    // used for anything, and recorded there with its wording. Nothing is
    // skipped — it moves.
    setLoading(true)
    setError('')

    // Whoever is signed in on this device is signed out first. See the note on
    // the email path: a stale session is how one account's answers end up on
    // another's profile.
    await supabase.auth.signOut()
    // Google keeps no answers of ours, so student or teacher waits on this
    // device for onboarding to read.
    try {
      localStorage.setItem('psy:signup-as', as)
    } catch {
      // asked again in onboarding
    }

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: getAuthCallbackUrl('/dashboard')
      }
    })

    if (error) {
      setError(error.message)
      setLoading(false)
    }
  }

  if (awaitingConfirmation) {
    return (
      <CheckEmail
        email={email.trim()}
        onResend={resendConfirmation}
        onChangeEmail={() => {
          setAwaitingConfirmation(false)
          setError('')
        }}
      />
    )
  }

  return (
    <AuthShell
      eyebrow="Create an account"
      title={teacher ? 'Your teaching, in one place.' : 'One subject, free, for as long as you want.'}
      intro={
        teacher
          ? 'Exam-style worksheets, the whole question bank and the syllabus for the subjects you teach. Never linked to your students.'
          : 'No card, no trial running out. Add a school code and every subject opens.'
      }
      footer={
        <>
          Already have an account?{' '}
          <Link href="/login" className="font-medium" style={{ color: 'var(--brand)' }}>
            Sign in
          </Link>
        </>
      }
    >
      <div className="mb-5 grid w-full grid-cols-2 gap-1 rounded-full border p-1" role="radiogroup" aria-label="I am a" style={{ borderColor: 'var(--border-strong)' }}>
        {[
          ['student', 'Student', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 8a7 7 0 0 1 14 0z'],
          ['teacher', 'Teacher', 'M12 4 2 9l10 5 8-4v6h2V9zM6 12.5V16c0 1.7 2.7 3 6 3s6-1.3 6-3v-3.5l-6 3z'],
        ].map(([v, label, d]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={as === v}
            onClick={() => setAs(v)}
            className="flex h-11 items-center justify-center gap-2 rounded-full text-[14px] font-semibold transition-colors"
            style={as === v ? { background: 'var(--brand-tint)', color: 'var(--brand)' } : { color: 'var(--text-muted)' }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d={d} />
            </svg>
            {label}
          </button>
        ))}
      </div>

      <GoogleButton onClick={handleGoogleSignup} disabled={loading} label="Continue with Google" />

      <OrRule />

          {/* Said before the form, not after the damage. */}
          {signedInAs && (
            <div
              className="elev mb-5 rounded-[12px] border p-4"
              style={{ borderColor: 'var(--status-developing)', background: 'var(--surface)' }}
            >
              <p className="text-[13.5px] font-medium">
                You are already signed in as {signedInAs}.
              </p>
              <p className="mt-1.5 text-[13px] leading-relaxed" style={{ color: 'var(--text-body)' }}>
                Making another account will sign you out of that one on this device. Your work
                stays on it, but the next screens will be the new account, not that one.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href="/dashboard" className="btn btn-solid control-sm">
                  Back to my account
                </Link>
                <button
                  onClick={() => setSignedInAs(null)}
                  className="btn btn-outline control-sm"
                  type="button"
                >
                  Make a new one anyway
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleSignup} className="flex flex-col gap-4">
            <div>
              <label className="label" htmlFor="signup-name">Full name</label>
              <input
                id="signup-name"
                autoComplete="name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="John Smith"
                required
                className="input"
              />
            </div>

            <div>
              <label className="label" htmlFor="signup-email">Email address</label>
              <input
                id="signup-email"
                autoComplete="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="user@example.com"
                required
                className="input"
              />
            </div>

            <div>
              <label className="label" htmlFor="signup-password">Password</label>
              <PasswordField
                id="signup-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="new-password"
                minLength={8}
              />
            </div>

            {/* A teacher's subjects open without one. */}
            {!teacher && (
            <div>
              <label className="label" htmlFor="signup-code">
                School code <span className="text-text-faint font-normal">(optional)</span>
              </label>
              <input
                id="signup-code"
                type="text"
                value={schoolCode}
                onChange={(e) => setSchoolCode(e.target.value)}
                placeholder="ABC123"
                autoCapitalize="characters"
                className="input uppercase"
              />
              <p className="text-text-faint text-xs mt-2">
                If your school has bought Project Syllabus, put the code here and every subject
                opens. Leave it blank to start on the free plan.
              </p>
            </div>
            )}

            {/* Both unticked by default and both required. Pre-ticked consent
                is not consent, and the PDPL wants it explicit for a minor.
                A teacher is not a minor: the terms only. */}
            <div
              className="flex flex-col rounded-[10px] border px-4"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              {!teacher && (
              <label className="flex cursor-pointer items-start gap-2.5 py-3">
                <input
                  type="checkbox"
                  checked={guardianOk}
                  onChange={(e) => setGuardianOk(e.target.checked)}
                  required
                  className="mt-[1px] h-[15px] w-[15px] shrink-0 accent-[var(--brand)]"
                />
                <span className="text-[12px] leading-[1.55]" style={{ color: 'var(--text-muted)' }}>
                  I have my parent or guardian&rsquo;s permission to use Project Syllabus.
                </span>
              </label>
              )}

              <label className="flex cursor-pointer items-start gap-2.5 py-2.5">
                <input
                  type="checkbox"
                  checked={termsOk}
                  onChange={(e) => setTermsOk(e.target.checked)}
                  required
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

            {error && <div className="error-box">{error}</div>}

            <SubmitButton disabled={loading || !consented}>
              {loading ? 'Creating account…' : 'Create account'}
            </SubmitButton>
          </form>
    </AuthShell>
  )
}
