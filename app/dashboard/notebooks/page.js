'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase'
import { getCurrentUser } from '@/lib/auth'
import { getProfile } from '@/lib/cache'
import { hasSyllabi } from '@/lib/access'
import DashboardLayout from '@/components/DashboardLayout'
import { Page, PageHeader, PageLoading, EmptyState } from '@/components/PageShell'
import { Plus, Dots, cardHue, tint, ago } from '@/components/notebooks/ui'

/**
 * Your notebooks, newest first, with a card to start another. Starting one
 * opens it straight away with "Add sources" up: a notebook is nothing until
 * it has something in it, and it names itself from what you add.
 */

export default function NotebooksPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [profile, setProfile] = useState(null)
  const [notebooks, setNotebooks] = useState(null)
  const [creating, setCreating] = useState(false)
  const [menu, setMenu] = useState(null)

  useEffect(() => {
    ;(async () => {
      const user = await getCurrentUser(supabase)
      if (!user) return router.push('/login')
      const p = await getProfile(supabase, user.id)
      if (!p) return router.push('/onboarding')
      setProfile(p)
      const { data } = await supabase
        .from('notebooks')
        .select('id, title, emoji, updated_at, notebook_sources(count)')
        .order('updated_at', { ascending: false })
      setNotebooks(data || [])
    })()
  }, [supabase, router])

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [menu])

  const create = async () => {
    if (creating) return
    setCreating(true)
    const user = await getCurrentUser(supabase)
    const { data, error } = await supabase.from('notebooks').insert({ user_id: user.id }).select('id').single()
    if (error) {
      setCreating(false)
      return window.alert('That did not save. Try again.')
    }
    router.push(`/dashboard/notebooks/${data.id}?add=1`)
  }

  const remove = async (n) => {
    if (!window.confirm(`Delete "${n.title}"? Its sources and everything made from them go with it. This cannot be undone.`)) return
    setNotebooks((list) => list.filter((x) => x.id !== n.id))
    await supabase.from('notebooks').delete().eq('id', n.id)
  }

  if (!profile || !notebooks) {
    return (
      <DashboardLayout profile={null}>
        <PageLoading title="Notebooks" width="wide" />
      </DashboardLayout>
    )
  }

  return (
    <DashboardLayout profile={profile}>
      <Page width="wide">
        <PageHeader title="Notebooks" subtitle="Your notes, PDFs and links in one place. Ask about them and turn them into quizzes, flashcards and lessons." />

        {!hasSyllabi(profile) ? (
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
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            <li>
              <button
                type="button"
                onClick={create}
                disabled={creating}
                className="flex aspect-[4/3.4] w-full flex-col items-center justify-center gap-3 rounded-[18px] border transition-colors hover:bg-[var(--surface-sunken)]"
                style={{ borderColor: 'var(--border-strong)', background: 'var(--surface)' }}
              >
                <span className="grid h-14 w-14 place-items-center rounded-full" style={{ background: 'var(--brand-tint)', color: 'var(--brand)' }}>
                  <Plus size={24} />
                </span>
                <span className="text-[14.5px] font-medium">{creating ? 'Opening…' : 'Create new notebook'}</span>
              </button>
            </li>
            {notebooks.map((n) => {
              const hue = cardHue(n.id)
              const count = n.notebook_sources?.[0]?.count ?? 0
              return (
                <li key={n.id} className="relative">
                  <Link
                    href={`/dashboard/notebooks/${n.id}`}
                    className="flex aspect-[4/3.4] w-full flex-col rounded-[18px] p-4 transition-[filter] hover:brightness-[0.97]"
                    style={{ background: tint(hue, 16) }}
                  >
                    <span className="text-[30px] leading-none">{n.emoji || '📓'}</span>
                    <span className="mt-auto line-clamp-3 text-[16px] font-semibold leading-snug tracking-[-0.01em]">{n.title}</span>
                    <span className="mt-1.5 text-[12px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {ago(n.updated_at)} · {count} source{count === 1 ? '' : 's'}
                    </span>
                  </Link>
                  <button
                    type="button"
                    aria-label={`Options for ${n.title}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      setMenu(menu === n.id ? null : n.id)
                    }}
                    className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full transition-colors hover:bg-[var(--surface)]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Dots />
                  </button>
                  {menu === n.id && (
                    <div className="absolute right-2 top-11 z-10 min-w-[140px] rounded-[12px] border p-1 shadow-[var(--shadow-raised)]" style={{ borderColor: 'var(--border-strong)', background: 'var(--surface)' }}>
                      <button type="button" onClick={() => remove(n)} className="w-full rounded-[8px] px-3 py-2 text-left text-[13px] hover:bg-[var(--surface-sunken)]">
                        Delete
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Page>
    </DashboardLayout>
  )
}
