'use client'

import { useCallback, useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase'
import { getCurrentUser } from '@/lib/auth'
import { getProfile } from '@/lib/cache'
import { hasSyllabi, accessibleSubjects } from '@/lib/access'
import DashboardLayout from '@/components/DashboardLayout'
import { Page, PageLoading, EmptyState } from '@/components/PageShell'
import AddSources from '@/components/notebooks/AddSources'
import SourcesPanel from '@/components/notebooks/SourcesPanel'
import ChatPanel from '@/components/notebooks/ChatPanel'
import ToolsPanel from '@/components/notebooks/ToolsPanel'
import { Back } from '@/components/notebooks/ui'

/**
 * One notebook, filling the screen in three panels:
 *
 *   Sources       what you added. Tick and untick to choose what Syllabi uses;
 *                 open one to read it.
 *   Chat          the overview of your sources, then a conversation that
 *                 answers only from them, citing each point.
 *   Study tools   quizzes, flashcards, lessons, study guides and mind maps
 *                 from your sources, and your own notes, all kept here.
 *
 * Either side folds away on a computer; a phone shows one panel at a time.
 */

const PANELS = [
  ['sources', 'Sources'],
  ['chat', 'Chat'],
  ['tools', 'Study tools'],
]

export default function NotebookPage() {
  const { id } = useParams()
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [profile, setProfile] = useState(null)
  const [notebook, setNotebook] = useState(null)
  const [missing, setMissing] = useState(false)
  const [sources, setSources] = useState([])
  const [items, setItems] = useState([])
  const [adding, setAdding] = useState(false)
  const [openSource, setOpenSource] = useState(null)
  const [openItem, setOpenItem] = useState(null)
  const [writing, setWriting] = useState(false)
  const [mobile, setMobile] = useState('chat')
  const [folded, setFolded] = useState({ sources: false, tools: false })
  const [autoFolded, setAutoFolded] = useState(false)

  useEffect(() => {
    ;(async () => {
      const user = await getCurrentUser(supabase)
      if (!user) return router.push('/login')
      const p = await getProfile(supabase, user.id)
      if (!p) return router.push('/onboarding')
      setProfile(p)
      const [nb, src, made] = await Promise.all([
        supabase.from('notebooks').select('id, title, subject, emoji, overview, chat').eq('id', id).maybeSingle(),
        supabase.from('notebook_sources').select('id, kind, name, url, enabled, created_at').eq('notebook_id', id).order('created_at'),
        supabase.from('notebook_items').select('id, kind, title, content, created_at').eq('notebook_id', id).order('created_at', { ascending: false }),
      ])
      if (!nb.data) return setMissing(true)
      setNotebook(nb.data)
      setSources(src.data || [])
      setItems(made.data || [])
      // Straight from "Create new notebook": sources first.
      if (new URLSearchParams(window.location.search).has('add') && !(src.data || []).length) setAdding(true)
    })()
  }, [supabase, router, id])

  const post = useCallback(
    async (path, body) => {
      const res = await fetch(`/api/notebooks/${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ notebookId: id, ...body }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Something went wrong. Try again.')
      return json
    },
    [id]
  )

  /** A new overview, title and emoji once the sources have changed. */
  const refreshOverview = useCallback(async () => {
    setWriting(true)
    try {
      const { notebook: next } = await post('overview', {})
      setNotebook((n) => ({ ...n, ...next }))
    } catch {
      // The overview is a nicety: the notebook works without it.
    }
    setWriting(false)
  }, [post])

  if (missing) {
    return (
      <DashboardLayout profile={profile}>
        <Page>
          <EmptyState
            title="That notebook is not here"
            description="It may have been deleted."
            action={
              <Link href="/dashboard/notebooks" className="btn btn-solid control-md">
                Your notebooks
              </Link>
            }
          />
        </Page>
      </DashboardLayout>
    )
  }
  if (!profile || !notebook) {
    return (
      <DashboardLayout profile={null}>
        <PageLoading title="Notebook" width="wide" />
      </DashboardLayout>
    )
  }
  if (!hasSyllabi(profile)) {
    return (
      <DashboardLayout profile={profile}>
        <Page>
          <EmptyState
            title="Notebooks come with Premium"
            description="A school code unlocks them."
            action={
              <Link href="/dashboard/profile#unlock" className="btn btn-solid control-md">
                Unlock
              </Link>
            }
          />
        </Page>
      </DashboardLayout>
    )
  }

  const rename = async (title) => {
    const clean = title.trim().slice(0, 120) || 'Untitled notebook'
    setNotebook((n) => ({ ...n, title: clean }))
    await supabase.from('notebooks').update({ title: clean }).eq('id', notebook.id)
  }

  const setEnabled = async (ids, enabled) => {
    setSources((list) => list.map((s) => (ids.includes(s.id) ? { ...s, enabled } : s)))
    await supabase.from('notebook_sources').update({ enabled }).in('id', ids)
  }

  const removeSource = async (s) => {
    if (!window.confirm(`Remove "${s.name}" from this notebook?`)) return
    setSources((list) => list.filter((x) => x.id !== s.id))
    if (openSource === s.id) setOpenSource(null)
    await supabase.from('notebook_sources').delete().eq('id', s.id)
    refreshOverview()
  }

  const showSource = (sourceId) => {
    if (!sources.some((s) => s.id === sourceId)) return
    setOpenSource(sourceId)
    setFolded((f) => ({ ...f, sources: false }))
    setMobile('sources')
  }

  // An open study tool needs the room: Sources folds away while it is open
  // (unless it was folded already) and comes back when it closes.
  const showItem = (item) => {
    setOpenItem(item?.id || null)
    if (!folded.sources) setAutoFolded(true)
    setFolded({ sources: true, tools: false })
    setMobile('tools')
  }

  const closeItem = () => {
    setOpenItem(null)
    if (autoFolded) setFolded((f) => ({ ...f, sources: false }))
    setAutoFolded(false)
  }

  const saveNote = async ({ title, text, cites }) => {
    const user = await getCurrentUser(supabase)
    const { data } = await supabase
      .from('notebook_items')
      .insert({ notebook_id: notebook.id, user_id: user.id, kind: 'note', title: (title || 'Note').slice(0, 150), content: { text, sources: cites || [] } })
      .select('id, kind, title, content, created_at')
      .single()
    if (data) setItems((list) => [data, ...list])
    return data
  }

  const updateItem = async (item, patch) => {
    setItems((list) => list.map((x) => (x.id === item.id ? { ...x, ...patch } : x)))
    await supabase.from('notebook_items').update(patch).eq('id', item.id)
  }

  const deleteItem = async (item) => {
    if (!window.confirm(`Delete "${item.title}"?`)) return
    setItems((list) => list.filter((x) => x.id !== item.id))
    if (openItem === item.id) closeItem()
    await supabase.from('notebook_items').delete().eq('id', item.id)
  }

  /** Cards into a deck named after the notebook, on the normal review schedule. */
  const addToDeck = async (item) => {
    const user = await getCurrentUser(supabase)
    if (!user) return false
    const subject = notebook.subject || accessibleSubjects(profile)[0] || 'General'
    const { data: deck, error: deckError } = await supabase.from('flashcard_decks').insert({ user_id: user.id, name: notebook.title.slice(0, 80) }).select('id').single()
    if (deckError) return false
    const rows = item.content.cards.map((c) => ({ user_id: user.id, deck_id: deck.id, subject, front: c.front, back: c.back, source: 'note' }))
    const { error } = await supabase.from('flashcards').insert(rows)
    if (error) return false
    await updateItem(item, { content: { ...item.content, addedTo: deck.id } })
    return true
  }

  const on = sources.filter((s) => s.enabled)
  const itemOpen = items.find((x) => x.id === openItem) || null

  // Desktop widths: a folded side is a narrow rail; an open study tool widens its panel.
  const sideWidth = (k) => (folded[k] ? 56 : k === 'tools' && itemOpen ? 'min(600px, 46%)' : k === 'tools' ? 330 : 300)

  return (
    <DashboardLayout profile={profile}>
      <div className="flex h-[calc(100dvh-3.5rem)] flex-col px-3 pb-3 pt-3 md:h-dvh md:px-4 md:pb-4">
        <header className="mb-3 flex min-h-[40px] items-center gap-2">
          <Link href="/dashboard/notebooks" aria-label="All notebooks" className="grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors hover:bg-[var(--surface-sunken)]" style={{ color: 'var(--text-muted)' }}>
            <Back />
          </Link>
          <span className="text-[22px] leading-none">{notebook.emoji || '📓'}</span>
          <Title value={notebook.title} onSave={rename} />
        </header>

        <div className="mb-3 flex gap-1 rounded-[12px] p-1 lg:hidden" style={{ background: 'var(--surface-sunken)' }}>
          {PANELS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setMobile(k)}
              className="flex-1 rounded-[9px] py-2 text-[13px] font-medium transition-colors"
              style={mobile === k ? { background: 'var(--surface)', color: 'var(--text)' } : { color: 'var(--text-muted)' }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex min-h-0 flex-1 gap-3">
          <div className={`${mobile === 'sources' ? 'flex' : 'hidden'} min-h-0 w-full lg:flex lg:w-auto lg:shrink-0`} style={{ '--w': typeof sideWidth('sources') === 'number' ? `${sideWidth('sources')}px` : sideWidth('sources') }}>
            <div className="flex min-h-0 w-full lg:w-[var(--w)] lg:transition-[width] lg:duration-200">
              <SourcesPanel
                supabase={supabase}
                sources={sources}
                folded={folded.sources}
                onFold={() => setFolded((f) => ({ ...f, sources: !f.sources }))}
                onAdd={() => setAdding(true)}
                onEnable={setEnabled}
                onRemove={removeSource}
                openId={openSource}
                onOpen={setOpenSource}
              />
            </div>
          </div>

          <div className={`${mobile === 'chat' ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-1 lg:flex`}>
            <ChatPanel
              notebook={notebook}
              setNotebook={setNotebook}
              sourceCount={on.length}
              hasSources={sources.length > 0}
              writing={writing}
              post={post}
              onAdd={() => setAdding(true)}
              onCite={showSource}
              onSaveNote={saveNote}
              onClear={() => supabase.from('notebooks').update({ chat: [] }).eq('id', notebook.id)}
            />
          </div>

          <div className={`${mobile === 'tools' ? 'flex' : 'hidden'} min-h-0 w-full lg:flex lg:w-auto lg:shrink-0`} style={{ '--w': typeof sideWidth('tools') === 'number' ? `${sideWidth('tools')}px` : sideWidth('tools') }}>
            <div className="flex min-h-0 w-full lg:w-[var(--w)] lg:transition-[width] lg:duration-200">
              <ToolsPanel
                items={items}
                ready={on.length > 0}
                folded={folded.tools}
                onFold={() => setFolded((f) => ({ ...f, tools: !f.tools }))}
                post={post}
                onMade={(item) => {
                  setItems((list) => [item, ...list])
                  showItem(item)
                }}
                open={itemOpen}
                onOpen={showItem}
                onClose={closeItem}
                onDelete={deleteItem}
                onUpdate={updateItem}
                onNewNote={async () => {
                  const note = await saveNote({ title: 'New note', text: '' })
                  if (note) showItem(note)
                }}
                onCite={showSource}
                onAddToDeck={addToDeck}
              />
            </div>
          </div>
        </div>
      </div>

      {adding && (
        <AddSources
          post={post}
          count={sources.length}
          onAdded={(s) => setSources((list) => [...list, s])}
          onClose={(added) => {
            setAdding(false)
            if (added) refreshOverview()
          }}
        />
      )}
    </DashboardLayout>
  )
}

function Title({ value, onSave }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(value)
  if (editing) {
    return (
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          setEditing(false)
          onSave(text)
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="min-w-0 flex-1 rounded-[8px] border px-2 py-1 text-[19px] font-semibold"
        style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }}
      />
    )
  }
  return (
    <button
      type="button"
      onClick={() => {
        setText(value)
        setEditing(true)
      }}
      title="Rename"
      className="min-w-0 truncate rounded-[8px] px-2 py-1 text-left text-[19px] font-semibold tracking-[-0.02em] hover:bg-[var(--surface-sunken)]"
    >
      {value}
    </button>
  )
}
