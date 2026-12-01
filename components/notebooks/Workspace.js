'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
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
import { Plus, cardHue, tint, ago } from '@/components/notebooks/ui'

/**
 * Notebooks, as one workspace.
 *
 * The page opens ready to work: add sources, ask, make things. Nothing is
 * created until you add something, and then it is an unsaved notebook that
 * is kept for you (reopening the page brings it back). Save it, with a name,
 * and it joins your notebooks in the list at the side, where any of them
 * opens in the same place.
 *
 * Three columns in one frame: Sources, Ask, Study tools. Either side folds to
 * a strip; an open study tool widens its column and folds Sources away while
 * it is open. A phone shows one column at a time, and the list as a drawer.
 */

const UNTITLED = 'Untitled notebook'
const COLUMNS = [
  ['sources', 'Sources'],
  ['ask', 'Ask'],
  ['tools', 'Study tools'],
]

export function NotebookList({ list, currentId, onOpen, onNew, onDelete }) {
  const saved = list.filter((n) => n.saved)
  const unsaved = list.filter((n) => !n.saved)
  const row = (n) => {
    const count = n.notebook_sources?.[0]?.count ?? 0
    const active = n.id === currentId
    return (
      <li key={n.id} className="group relative">
        <button
          type="button"
          onClick={() => onOpen(n.id)}
          className="flex w-full items-center gap-2.5 rounded-[10px] px-2 py-2 text-left transition-colors hover:bg-[var(--surface-sunken)]"
          style={active ? { background: 'var(--brand-tint)' } : undefined}
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] text-[13px] font-semibold" style={{ background: tint(cardHue(n.id), 18), color: cardHue(n.id) }}>
            {(n.title || 'N').trim().charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1 pr-4">
            <span className="block truncate text-[13px] font-medium">{n.title}</span>
            <span className="block text-[11px] tabular-nums" style={{ color: 'var(--text-faint)' }}>
              {count} source{count === 1 ? '' : 's'} · {ago(n.updated_at)}
            </span>
          </span>
        </button>
        <button type="button" onClick={() => onDelete(n)} aria-label={`Delete ${n.title}`} className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded px-1 text-[16px] leading-none opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100" style={{ color: 'var(--text-faint)' }}>
          ×
        </button>
      </li>
    )
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-11 shrink-0 items-center px-4">
        <h2 className="flex-1 text-[10.5px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--text-faint)' }}>
          Notebooks
        </h2>
      </div>
      <div className="px-3">
        <button type="button" onClick={onNew} className="btn btn-solid control-sm w-full gap-1.5">
          <Plus size={14} />
          New notebook
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-3">
        {unsaved.length > 0 && (
          <>
            <p className="px-2 pb-1 text-[11px] font-medium" style={{ color: 'var(--text-faint)' }}>
              Not saved yet
            </p>
            <ul className="mb-3 flex flex-col">{unsaved.map(row)}</ul>
          </>
        )}
        {saved.length === 0 ? (
          <p className="px-2 text-[12px] leading-relaxed" style={{ color: 'var(--text-faint)' }}>
            Notebooks you save show here, so you can come back to them.
          </p>
        ) : (
          <>
            {unsaved.length > 0 && (
              <p className="px-2 pb-1 text-[11px] font-medium" style={{ color: 'var(--text-faint)' }}>
                Saved
              </p>
            )}
            <ul className="flex flex-col">{saved.map(row)}</ul>
          </>
        )}
      </div>
    </div>
  )
}

export default function Workspace({ initialId = null }) {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [profile, setProfile] = useState(null)
  const [loaded, setLoaded] = useState(false)
  const [missing, setMissing] = useState(false)
  const [list, setList] = useState([])
  const [notebook, setNotebook] = useState(null)
  const [sources, setSources] = useState([])
  const [items, setItems] = useState([])
  const [adding, setAdding] = useState(false)
  const [openSource, setOpenSource] = useState(null)
  const [openItem, setOpenItem] = useState(null)
  const [writing, setWriting] = useState(false)
  const [mobile, setMobile] = useState('ask')
  const [folded, setFolded] = useState({ sources: false, tools: false })
  const [autoFolded, setAutoFolded] = useState(false)
  const [listShown, setListShown] = useState(true)
  const [drawer, setDrawer] = useState(false)
  const [naming, setNaming] = useState(null)
  // The notebook in use, for code that runs after an await.
  const current = useRef(null)
  const creating = useRef(null)

  const setUrl = (id) => window.history.replaceState(null, '', id ? `/dashboard/notebooks/${id}` : '/dashboard/notebooks?new=1')

  const reset = () => {
    current.current = null
    setNotebook(null)
    setSources([])
    setItems([])
    setOpenSource(null)
    setOpenItem(null)
    setNaming(null)
  }

  const open = useCallback(
    async (id) => {
      const [nb, src, made] = await Promise.all([
        supabase.from('notebooks').select('id, title, subject, overview, chat, saved').eq('id', id).maybeSingle(),
        supabase.from('notebook_sources').select('id, kind, name, url, enabled, created_at').eq('notebook_id', id).order('created_at'),
        supabase.from('notebook_items').select('id, kind, title, content, created_at').eq('notebook_id', id).order('created_at', { ascending: false }),
      ])
      if (!nb.data) return false
      current.current = nb.data
      setNotebook(nb.data)
      setSources(src.data || [])
      setItems(made.data || [])
      setOpenSource(null)
      setOpenItem(null)
      setNaming(null)
      setDrawer(false)
      window.history.replaceState(null, '', `/dashboard/notebooks/${id}`)
      return true
    },
    [supabase]
  )

  useEffect(() => {
    ;(async () => {
      const user = await getCurrentUser(supabase)
      if (!user) return router.push('/login')
      const p = await getProfile(supabase, user.id)
      if (!p) return router.push('/onboarding')
      setProfile(p)
      if (!hasSyllabi(p)) return setLoaded(true)
      setListShown(window.innerWidth >= 1380)
      const { data: all } = await supabase.from('notebooks').select('id, title, saved, updated_at, notebook_sources(count)').order('updated_at', { ascending: false })
      setList(all || [])
      // A notebook named in the address; otherwise the latest one not saved
      // yet, so work in progress is never lost; otherwise a clean start.
      const fresh = new URLSearchParams(window.location.search).has('new')
      const target = initialId || (!fresh && (all || []).find((n) => !n.saved)?.id)
      if (target && !(await open(target)) && initialId) setMissing(true)
      setLoaded(true)
    })()
  }, [supabase, router, initialId, open])

  /** The notebook to add to, made the first time something is added. */
  const ensure = useCallback(async () => {
    if (current.current) return current.current.id
    if (!creating.current) {
      creating.current = (async () => {
        const user = await getCurrentUser(supabase)
        const { data, error } = await supabase.from('notebooks').insert({ user_id: user.id }).select('id, title, subject, overview, chat, saved, updated_at').single()
        creating.current = null
        if (error) throw new Error('That did not save. Try again.')
        current.current = data
        setNotebook(data)
        setList((l) => [{ ...data, notebook_sources: [{ count: 0 }] }, ...l])
        window.history.replaceState(null, '', `/dashboard/notebooks/${data.id}`)
        return data.id
      })()
    }
    return creating.current
  }, [supabase])

  const post = useCallback(
    async (path, body) => {
      const notebookId = await ensure()
      const res = await fetch(`/api/notebooks/${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ notebookId, ...body }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Something went wrong. Try again.')
      return json
    },
    [ensure]
  )

  const touchList = useCallback((id, patch) => setList((l) => l.map((n) => (n.id === id ? { ...n, ...patch, updated_at: new Date().toISOString() } : n))), [])
  /** The list's source count, moved by however many were added or removed. */
  const bumpCount = useCallback(
    (id, by) => setList((l) => l.map((n) => (n.id === id ? { ...n, notebook_sources: [{ count: Math.max(0, (n.notebook_sources?.[0]?.count || 0) + by) }], updated_at: new Date().toISOString() } : n))),
    []
  )

  const refreshOverview = useCallback(async () => {
    setWriting(true)
    try {
      const { notebook: next } = await post('overview', {})
      setNotebook((n) => ({ ...n, ...next }))
      if (current.current) touchList(current.current.id, { title: next.title })
    } catch {
      // The briefing is a nicety: the notebook works without it.
    }
    setWriting(false)
  }, [post, touchList])

  if (missing) {
    return (
      <DashboardLayout profile={profile}>
        <Page>
          <EmptyState
            title="That notebook is not here"
            description="It may have been deleted."
            action={
              <Link href="/dashboard/notebooks?new=1" className="btn btn-solid control-md">
                Start a notebook
              </Link>
            }
          />
        </Page>
      </DashboardLayout>
    )
  }
  if (!profile || !loaded) {
    return (
      <DashboardLayout profile={null}>
        <PageLoading title="Notebooks" width="wide" />
      </DashboardLayout>
    )
  }
  if (!hasSyllabi(profile)) {
    return (
      <DashboardLayout profile={profile}>
        <Page>
          <EmptyState
            title="Notebooks come with Premium"
            description="Bring your own notes and Syllabi turns them into quizzes, flashcards and lessons, answering only from what you gave it. A school code unlocks it."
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

  const startNew = () => {
    reset()
    setUrl(null)
    setDrawer(false)
    setMobile('ask')
  }

  const deleteNotebook = async (n) => {
    if (!window.confirm(`Delete "${n.title}"? Its sources and everything made from them go with it. This cannot be undone.`)) return
    setList((l) => l.filter((x) => x.id !== n.id))
    if (notebook?.id === n.id) startNew()
    await supabase.from('notebooks').delete().eq('id', n.id)
  }

  const save = async (name) => {
    const id = await ensure()
    const title = name.trim().slice(0, 120) || notebook?.title || UNTITLED
    setNotebook((n) => ({ ...n, title, saved: true }))
    current.current = { ...current.current, title, saved: true }
    touchList(id, { title, saved: true })
    setNaming(null)
    await supabase.from('notebooks').update({ title, saved: true, updated_at: new Date().toISOString() }).eq('id', id)
  }

  const setEnabled = async (ids, enabled) => {
    setSources((l) => l.map((s) => (ids.includes(s.id) ? { ...s, enabled } : s)))
    await supabase.from('notebook_sources').update({ enabled }).in('id', ids)
  }

  const removeSource = async (s) => {
    if (!window.confirm(`Remove "${s.name}" from this notebook?`)) return
    setSources((l) => l.filter((x) => x.id !== s.id))
    if (openSource === s.id) setOpenSource(null)
    bumpCount(notebook.id, -1)
    await supabase.from('notebook_sources').delete().eq('id', s.id)
    refreshOverview()
  }

  const showSource = (id) => {
    if (!sources.some((s) => s.id === id)) return
    setOpenSource(id)
    setFolded((f) => ({ ...f, sources: false }))
    setMobile('sources')
  }

  const showItem = (item) => {
    setOpenItem(item.id)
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
    const notebookId = await ensure()
    const user = await getCurrentUser(supabase)
    const { data } = await supabase
      .from('notebook_items')
      .insert({ notebook_id: notebookId, user_id: user.id, kind: 'note', title: (title || 'Note').slice(0, 150), content: { text, sources: cites || [] } })
      .select('id, kind, title, content, created_at')
      .single()
    if (data) setItems((l) => [data, ...l])
    return data
  }

  const updateItem = async (item, patch) => {
    setItems((l) => l.map((x) => (x.id === item.id ? { ...x, ...patch } : x)))
    await supabase.from('notebook_items').update(patch).eq('id', item.id)
  }

  const deleteItem = async (item) => {
    if (!window.confirm(`Delete "${item.title}"?`)) return
    setItems((l) => l.filter((x) => x.id !== item.id))
    if (openItem === item.id) closeItem()
    await supabase.from('notebook_items').delete().eq('id', item.id)
  }

  const addToDeck = async (item) => {
    const user = await getCurrentUser(supabase)
    if (!user) return false
    const subject = notebook?.subject || accessibleSubjects(profile)[0] || 'General'
    const { data: deck, error: deckError } = await supabase.from('flashcard_decks').insert({ user_id: user.id, name: (notebook?.title || 'Notebook').slice(0, 80) }).select('id').single()
    if (deckError) return false
    const { error } = await supabase.from('flashcards').insert(item.content.cards.map((c) => ({ user_id: user.id, deck_id: deck.id, subject, front: c.front, back: c.back, source: 'note' })))
    if (error) return false
    await updateItem(item, { content: { ...item.content, addedTo: deck.id } })
    return true
  }

  const on = sources.filter((s) => s.enabled).length
  const itemOpen = items.find((x) => x.id === openItem) || null
  const hasContent = sources.length > 0 || items.length > 0
  const width = (k) => (folded[k] ? '56px' : k === 'tools' ? (itemOpen ? 'min(580px, 50%)' : '310px') : '280px')
  const list_ = <NotebookList list={list} currentId={notebook?.id} onOpen={open} onNew={startNew} onDelete={deleteNotebook} />

  return (
    <DashboardLayout profile={profile}>
      <div className="flex h-[calc(100dvh-3.5rem)] flex-col gap-3 p-3 md:h-dvh md:p-4">
        <header className="flex min-h-[40px] flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => (window.innerWidth >= 1024 ? setListShown((v) => !v) : setDrawer(true))}
            className="btn btn-outline control-sm shrink-0"
            aria-expanded={listShown}
          >
            Notebooks
            <span className="tabular-nums" style={{ color: 'var(--text-faint)' }}>
              {list.filter((n) => n.saved).length}
            </span>
          </button>

          {naming !== null ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                save(naming)
              }}
              className="flex min-w-0 flex-1 items-center gap-2"
            >
              <input autoFocus value={naming} onChange={(e) => setNaming(e.target.value)} placeholder="Name this notebook" className="control-sm min-w-0 flex-1 rounded-[9px] border px-3 text-[14px]" style={{ borderColor: 'var(--brand)', background: 'var(--bg)' }} />
              <button type="submit" className="btn btn-solid control-sm">
                Save
              </button>
              <button type="button" onClick={() => setNaming(null)} className="btn btn-quiet control-sm">
                Cancel
              </button>
            </form>
          ) : (
            <>
              <button
                type="button"
                disabled={!notebook}
                onClick={() => setNaming(notebook.title === UNTITLED ? '' : notebook.title)}
                title={notebook ? 'Rename' : undefined}
                className="min-w-0 truncate rounded-[8px] px-2 py-1 text-left text-[17px] font-semibold tracking-[-0.015em] enabled:hover:bg-[var(--surface-sunken)]"
                style={{ color: notebook && notebook.title !== UNTITLED ? 'var(--text)' : 'var(--text-muted)' }}
              >
                {notebook ? notebook.title : 'New notebook'}
              </button>
              {notebook?.saved ? (
                <span className="shrink-0 text-[12px] font-medium" style={{ color: 'var(--brand)' }}>
                  Saved
                </span>
              ) : (
                hasContent && (
                  <>
                    <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ background: 'var(--surface-sunken)', color: 'var(--text-faint)' }}>
                      Not saved
                    </span>
                    <button type="button" onClick={() => setNaming(notebook?.title === UNTITLED ? '' : notebook?.title || '')} className="btn btn-solid control-sm ml-auto shrink-0">
                      Save notebook
                    </button>
                  </>
                )
              )}
            </>
          )}
        </header>

        <div className="flex gap-1 rounded-[12px] p-1 lg:hidden" style={{ background: 'var(--surface-sunken)' }}>
          {COLUMNS.map(([k, label]) => (
            <button key={k} type="button" onClick={() => setMobile(k)} className="flex-1 rounded-[9px] py-2 text-[13px] font-medium transition-colors" style={mobile === k ? { background: 'var(--surface)', color: 'var(--text)' } : { color: 'var(--text-muted)' }}>
              {label}
            </button>
          ))}
        </div>

        <div className="flex min-h-0 flex-1 gap-3">
          {listShown && (
            <aside className="hidden w-[232px] shrink-0 flex-col rounded-[16px] border lg:flex" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }} aria-label="Your notebooks">
              {list_}
            </aside>
          )}

          <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden rounded-[16px] border" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
            <div className={`${mobile === 'sources' ? 'flex' : 'hidden'} min-h-0 w-full border-r lg:flex lg:w-[var(--w)] lg:shrink-0 lg:transition-[width] lg:duration-200`} style={{ '--w': width('sources'), borderColor: 'var(--border)' }}>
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

            <div className={`${mobile === 'ask' ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-1 lg:flex`}>
              <ChatPanel
                notebook={notebook || { title: UNTITLED, chat: [] }}
                setNotebook={setNotebook}
                sourceCount={on}
                hasSources={sources.length > 0}
                writing={writing}
                post={post}
                onAdd={() => setAdding(true)}
                onCite={showSource}
                onSaveNote={saveNote}
                onClear={() => notebook && supabase.from('notebooks').update({ chat: [] }).eq('id', notebook.id)}
              />
            </div>

            <div className={`${mobile === 'tools' ? 'flex' : 'hidden'} min-h-0 w-full border-l lg:flex lg:w-[var(--w)] lg:shrink-0 lg:transition-[width] lg:duration-200`} style={{ '--w': width('tools'), borderColor: 'var(--border)' }}>
              <ToolsPanel
                items={items}
                ready={on > 0}
                folded={folded.tools}
                onFold={() => setFolded((f) => ({ ...f, tools: !f.tools }))}
                post={post}
                onMade={(item) => {
                  setItems((l) => [item, ...l])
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

      {/* Phone: the list slides in from the side. */}
      {drawer && (
        <div className="fixed inset-0 z-[55] lg:hidden" role="dialog" aria-modal="true" aria-label="Your notebooks">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
          <aside className="absolute left-0 top-0 flex h-full w-[280px] flex-col border-r shadow-2xl" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
            {list_}
          </aside>
        </div>
      )}

      {adding && (
        <AddSources
          post={post}
          count={sources.length}
          onAdded={(s) => {
            setSources((l) => [...l, s])
            if (current.current) bumpCount(current.current.id, 1)
          }}
          onClose={(added) => {
            setAdding(false)
            if (added) refreshOverview()
          }}
        />
      )}
    </DashboardLayout>
  )
}
