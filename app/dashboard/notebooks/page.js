'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase'
import { getCurrentUser } from '@/lib/auth'
import { getProfile } from '@/lib/cache'
import { hasSyllabi, accessibleSubjects } from '@/lib/access'
import DashboardLayout from '@/components/DashboardLayout'
import { Page, PageHeader, PageLoading, EmptyState } from '@/components/PageShell'
import { IconArrowRight } from '@/components/Icons'

/**
 * Your notebooks: one per topic, chapter or anything you are revising, each
 * holding your own sources and everything Syllabi made from them.
 */

const ago = (iso) => {
  const d = (Date.now() - new Date(iso).getTime()) / 86400000
  if (d < 1) return 'Today'
  if (d < 2) return 'Yesterday'
  if (d < 7) return `${Math.floor(d)} days ago`
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

export default function NotebooksPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [profile, setProfile] = useState(null)
  const [notebooks, setNotebooks] = useState(null)
  const [creating, setCreating] = useState(false)
  const [title, setTitle] = useState('')
  const [subject, setSubject] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    ;(async () => {
      const user = await getCurrentUser(supabase)
      if (!user) return router.push('/login')
      const p = await getProfile(supabase, user.id)
      if (!p) return router.push('/onboarding')
      setProfile(p)
      const { data } = await supabase
        .from('notebooks')
        .select('id, title, subject, updated_at, notebook_sources(count), notebook_items(count)')
        .order('updated_at', { ascending: false })
      setNotebooks(data || [])
    })()
  }, [supabase, router])

  const create = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const user = await getCurrentUser(supabase)
    const { data, error: err } = await supabase
      .from('notebooks')
      .insert({ user_id: user.id, title: title.trim() || 'Untitled notebook', subject: subject || null })
      .select('id')
      .single()
    setBusy(false)
    if (err) return setError('That did not save. Try again.')
    router.push(`/dashboard/notebooks/${data.id}`)
  }

  if (!profile || !notebooks) {
    return (
      <DashboardLayout profile={null}>
        <PageLoading title="Notebooks" />
      </DashboardLayout>
    )
  }

  const allowed = hasSyllabi(profile)
  const subjects = accessibleSubjects(profile)

  return (
    <DashboardLayout profile={profile}>
      <Page>
        <PageHeader
          title="Notebooks"
          subtitle="Add your own notes, PDFs, photos and links. Ask about them, and turn them into quizzes, flashcards, lessons and more."
          action={
            allowed && !creating && (
              <button type="button" onClick={() => setCreating(true)} className="btn btn-solid control-md">
                New notebook
              </button>
            )
          }
        />

        {!allowed ? (
          <EmptyState
            title="Notebooks come with Premium"
            description="Bring your own notes and Syllabi turns them into quizzes, flashcards and lessons, answering only from what you gave it. A school code unlocks it."
            action={
              <Link href="/dashboard/profile#unlock" className="btn btn-solid control-md">
                Unlock
              </Link>
            }
          />
        ) : (
          <>
            {creating && (
              <form
                onSubmit={create}
                className="mb-8 flex flex-col gap-3 rounded-[16px] border p-5 sm:flex-row sm:items-end"
                style={{ borderColor: 'var(--brand)', background: 'var(--brand-tint)' }}
              >
                <label className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <span className="text-[12.5px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    Name
                  </span>
                  <input
                    autoFocus
                    value={title}
                    onChange={(e) => setTitle(e.target.value.slice(0, 120))}
                    placeholder="Cell biology, chapter 2"
                    className="control-md rounded-[10px] border px-3 text-[14px]"
                    style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }}
                  />
                </label>
                <label className="flex flex-col gap-1.5 sm:w-56">
                  <span className="text-[12.5px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    Subject (optional)
                  </span>
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="control-md rounded-[10px] border px-2 text-[14px]"
                    style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }}
                  >
                    <option value="">None</option>
                    {subjects.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setCreating(false)} className="btn btn-quiet control-md">
                    Cancel
                  </button>
                  <button type="submit" disabled={busy} className="btn btn-solid control-md">
                    {busy ? 'Creating…' : 'Create'}
                  </button>
                </div>
                {error && <p className="text-[13px] text-[var(--status-weak)]">{error}</p>}
              </form>
            )}

            {notebooks.length === 0 && !creating ? (
              <EmptyState
                title="Start your first notebook"
                description="One notebook per topic works well. Add your class notes or a textbook chapter, then ask questions or make a quiz from it."
                action={
                  <button type="button" onClick={() => setCreating(true)} className="btn btn-solid control-md">
                    New notebook
                  </button>
                }
              />
            ) : (
              <ul className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {notebooks.map((n) => (
                  <li key={n.id}>
                    <Link
                      href={`/dashboard/notebooks/${n.id}`}
                      className="elev lift group flex h-full flex-col rounded-[14px] border p-5"
                      style={{ borderColor: 'var(--border-strong)', background: 'var(--surface)' }}
                    >
                      <span className="text-[11.5px] font-medium" style={{ color: 'var(--text-faint)' }}>
                        {n.subject || 'Notebook'}
                      </span>
                      <span className="mt-1.5 flex items-center gap-1 text-[15px] font-semibold tracking-[-0.01em]">
                        {n.title}
                        <IconArrowRight width={13} height={13} className="-translate-x-1 opacity-0 transition-[opacity,transform] duration-150 group-hover:translate-x-0 group-hover:opacity-100" />
                      </span>
                      <span className="mt-auto pt-4 text-[12px] tabular-nums" style={{ color: 'var(--text-faint)' }}>
                        {n.notebook_sources?.[0]?.count ?? 0} sources · {n.notebook_items?.[0]?.count ?? 0} made · {ago(n.updated_at)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Page>
    </DashboardLayout>
  )
}
