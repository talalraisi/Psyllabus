'use client'

import { useEffect, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase'
import { getCurrentUser } from '@/lib/auth'
import { getProfile } from '@/lib/cache'
import { hasSyllabi, accessibleSubjects } from '@/lib/access'
import { KINDS } from '@/lib/notebooks'
import DashboardLayout from '@/components/DashboardLayout'
import { Page, PageLoading, EmptyState } from '@/components/PageShell'
import { prepare, FileProblem } from '@/components/syllabi/files'
import { ItemView, Rich } from '@/components/notebooks/ItemViews'

/**
 * One notebook. Three parts, side by side on a computer and as tabs on a
 * phone:
 *
 *   Sources   what you added: notes, PDFs, photos, links. Switch one off and
 *             nothing uses it until you switch it back on.
 *   Ask       a conversation that answers only from the sources, citing them.
 *   Make      quizzes, flashcards, lessons, study guides and mind maps from
 *             the sources, kept here to come back to.
 */

const KIND_LABEL = { pdf: 'PDF', image: 'Photo', text: 'Text', paste: 'Notes', link: 'Link' }
const MADE_ORDER = ['quiz', 'cards', 'lesson', 'guide', 'map']
const STARTERS = ['Summarise my sources', 'What are the key terms I need to know?', 'What could come up in an exam on this?', 'Explain the hardest part simply']

function KindIcon({ kind }) {
  const paths = {
    pdf: <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5" />,
    image: (
      <>
        <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
        <circle cx="9" cy="10" r="1.6" />
        <path d="m20.5 16-5-5-8 8.5" />
      </>
    ),
    link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
    paste: <path d="M5 6h14M5 10h14M5 14h10M5 18h7" />,
    text: <path d="M5 6h14M5 10h14M5 14h10M5 18h7" />,
  }
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      {paths[kind] || paths.text}
    </svg>
  )
}

const panel = { borderColor: 'var(--border-strong)', background: 'var(--surface)' }
const when = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

export default function NotebookPage() {
  const { id } = useParams()
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [profile, setProfile] = useState(null)
  const [notebook, setNotebook] = useState(null)
  const [missing, setMissing] = useState(false)
  const [sources, setSources] = useState([])
  const [items, setItems] = useState([])
  const [chat, setChat] = useState([])
  // What the middle shows: the chat, an item, or a source's text.
  const [view, setView] = useState({ type: 'chat' })
  // Phone only: which of the three parts is showing.
  const [tab, setTab] = useState('ask')

  useEffect(() => {
    ;(async () => {
      const user = await getCurrentUser(supabase)
      if (!user) return router.push('/login')
      const p = await getProfile(supabase, user.id)
      if (!p) return router.push('/onboarding')
      setProfile(p)
      const [nb, src, made] = await Promise.all([
        supabase.from('notebooks').select('id, title, subject, chat').eq('id', id).maybeSingle(),
        supabase.from('notebook_sources').select('id, kind, name, url, enabled, created_at').eq('notebook_id', id).order('created_at'),
        supabase.from('notebook_items').select('id, kind, title, content, created_at').eq('notebook_id', id).order('created_at', { ascending: false }),
      ])
      if (!nb.data) return setMissing(true)
      setNotebook(nb.data)
      setChat(Array.isArray(nb.data.chat) ? nb.data.chat : [])
      setSources(src.data || [])
      setItems(made.data || [])
    })()
  }, [supabase, router, id])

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

  const post = async (path, body) => {
    const res = await fetch(`/api/notebooks/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ notebookId: notebook.id, ...body }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error || 'Something went wrong. Try again.')
    return json
  }

  const rename = async (title) => {
    const clean = title.trim().slice(0, 120) || 'Untitled notebook'
    setNotebook((n) => ({ ...n, title: clean }))
    await supabase.from('notebooks').update({ title: clean, updated_at: new Date().toISOString() }).eq('id', notebook.id)
  }

  const remove = async () => {
    if (!window.confirm(`Delete "${notebook.title}"? Its sources and everything made from them go with it. This cannot be undone.`)) return
    await supabase.from('notebooks').delete().eq('id', notebook.id)
    router.push('/dashboard/notebooks')
  }

  const toggleSource = async (s) => {
    setSources((list) => list.map((x) => (x.id === s.id ? { ...x, enabled: !x.enabled } : x)))
    await supabase.from('notebook_sources').update({ enabled: !s.enabled }).eq('id', s.id)
  }

  const deleteSource = async (s) => {
    if (!window.confirm(`Remove "${s.name}" from this notebook?`)) return
    setSources((list) => list.filter((x) => x.id !== s.id))
    if (view.type === 'source' && view.id === s.id) setView({ type: 'chat' })
    await supabase.from('notebook_sources').delete().eq('id', s.id)
  }

  const openSource = (sourceId) => {
    setView({ type: 'source', id: sourceId })
    setTab('ask')
  }

  const openItem = (item) => {
    setView({ type: 'item', id: item.id })
    setTab('ask')
  }

  const deleteItem = async (item) => {
    if (!window.confirm(`Delete "${item.title}"?`)) return
    setItems((list) => list.filter((x) => x.id !== item.id))
    if (view.type === 'item' && view.id === item.id) setView({ type: 'chat' })
    await supabase.from('notebook_items').delete().eq('id', item.id)
  }

  /** The cards go into a deck named after the notebook, on the normal review schedule. */
  const addToDeck = async (item) => {
    const user = await getCurrentUser(supabase)
    if (!user) return false
    const subject = notebook.subject || accessibleSubjects(profile)[0] || 'General'
    const { data: deck, error: deckError } = await supabase
      .from('flashcard_decks')
      .insert({ user_id: user.id, name: notebook.title.slice(0, 80) })
      .select('id')
      .single()
    if (deckError) return false
    const rows = item.content.cards.map((c) => ({ user_id: user.id, deck_id: deck.id, subject, front: c.front, back: c.back, source: 'note' }))
    const { error } = await supabase.from('flashcards').insert(rows)
    if (error) return false
    const content = { ...item.content, addedTo: deck.id }
    await supabase.from('notebook_items').update({ content }).eq('id', item.id)
    setItems((list) => list.map((x) => (x.id === item.id ? { ...x, content } : x)))
    return true
  }

  const on = sources.filter((s) => s.enabled)

  return (
    <DashboardLayout profile={profile}>
      <div className="mx-auto w-full max-w-[1500px] px-4 pb-10 pt-6 md:px-8">
        <Header notebook={notebook} onRename={rename} onDelete={remove} />

        {/* Phone: one part at a time. */}
        <div className="mb-4 flex gap-1 rounded-[12px] p-1 lg:hidden" style={{ background: 'var(--surface-sunken)' }}>
          {[
            ['sources', `Sources (${sources.length})`],
            ['ask', view.type === 'chat' ? 'Ask' : 'Open'],
            ['make', 'Make'],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className="flex-1 rounded-[9px] py-2 text-[13px] font-medium transition-colors"
              style={tab === k ? { background: 'var(--surface)', color: 'var(--text)' } : { color: 'var(--text-muted)' }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-[270px_minmax(0,1fr)_290px] lg:items-start">
          <div className={tab === 'sources' ? '' : 'hidden lg:block'}>
            <Sources
              sources={sources}
              post={post}
              onAdded={(s) => setSources((list) => [...list, s])}
              onToggle={toggleSource}
              onDelete={deleteSource}
              onOpen={openSource}
            />
          </div>

          <div className={tab === 'ask' ? '' : 'hidden lg:block'}>
            {view.type === 'item' && items.find((x) => x.id === view.id) ? (
              <Opened title={items.find((x) => x.id === view.id).title} eyebrow={KINDS[items.find((x) => x.id === view.id).kind].title} onClose={() => setView({ type: 'chat' })}>
                <ItemView key={view.id} item={items.find((x) => x.id === view.id)} onCite={openSource} onAddToDeck={addToDeck} />
              </Opened>
            ) : view.type === 'source' && sources.find((x) => x.id === view.id) ? (
              <SourceText supabase={supabase} source={sources.find((x) => x.id === view.id)} onClose={() => setView({ type: 'chat' })} />
            ) : (
              <Ask chat={chat} setChat={setChat} post={post} ready={on.length > 0} onCite={openSource} />
            )}
          </div>

          <div className={tab === 'make' ? '' : 'hidden lg:block'}>
            <Make items={items} post={post} ready={on.length > 0} onMade={(item) => { setItems((list) => [item, ...list]); openItem(item) }} onOpen={openItem} onDelete={deleteItem} openId={view.type === 'item' ? view.id : null} />
          </div>
        </div>
      </div>
    </DashboardLayout>
  )
}

/* ---------------------------------------------------------------- header */

function Header({ notebook, onRename, onDelete }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(notebook.title)
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <Link href="/dashboard/notebooks" className="text-[13px] font-medium hover:underline" style={{ color: 'var(--text-muted)' }}>
        Notebooks
      </Link>
      <span style={{ color: 'var(--text-faint)' }}>/</span>
      {editing ? (
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => {
            setEditing(false)
            onRename(value)
          }}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="min-w-0 flex-1 rounded-[8px] border px-2 py-1 text-[20px] font-semibold"
          style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }}
        />
      ) : (
        <button type="button" onClick={() => setEditing(true)} title="Rename" className="min-w-0 truncate text-left text-[20px] font-semibold tracking-[-0.02em] hover:underline">
          {notebook.title}
        </button>
      )}
      {notebook.subject && (
        <span className="rounded-full px-2.5 py-0.5 text-[12px] font-medium" style={{ background: 'var(--brand-tint)', color: 'var(--brand)' }}>
          {notebook.subject}
        </span>
      )}
      <button type="button" onClick={onDelete} className="ml-auto text-[12.5px] font-medium hover:underline" style={{ color: 'var(--text-faint)' }}>
        Delete notebook
      </button>
    </div>
  )
}

/* --------------------------------------------------------------- sources */

function Sources({ sources, post, onAdded, onToggle, onDelete, onOpen }) {
  const [adding, setAdding] = useState(sources.length === 0)
  const [mode, setMode] = useState('upload')
  const [text, setText] = useState('')
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [queue, setQueue] = useState([]) // { name, state: 'reading'|'done'|error string }
  const [error, setError] = useState('')
  const fileRef = useRef(null)
  const busy = queue.some((q) => q.state === 'reading')

  const upload = async (files) => {
    setError('')
    for (const file of files) {
      setQueue((q) => [...q, { name: file.name, state: 'reading' }])
      const mark = (state) => setQueue((q) => q.map((x) => (x.name === file.name && x.state === 'reading' ? { ...x, state } : x)))
      try {
        let json
        if (file.type.startsWith('text/') || /\.(txt|md|csv)$/i.test(file.name)) {
          json = await post('source', { kind: 'paste', name: file.name, text: await file.text() })
        } else {
          const ready = await prepare(file)
          json = await post('source', { kind: 'file', name: file.name, data: ready.data })
        }
        onAdded(json.source)
        mark('done')
      } catch (e) {
        mark(e instanceof FileProblem || e instanceof Error ? e.message : 'That file could not be added.')
      }
    }
  }

  const submitPaste = async () => {
    setError('')
    try {
      const json = await post('source', { kind: 'paste', name: name.trim(), text })
      onAdded(json.source)
      setText('')
      setName('')
    } catch (e) {
      setError(e.message)
    }
  }

  const submitLink = async () => {
    setError('')
    setQueue((q) => [...q, { name: url, state: 'reading' }])
    try {
      const json = await post('source', { kind: 'link', url: url.trim() })
      onAdded(json.source)
      setQueue((q) => q.map((x) => (x.name === url && x.state === 'reading' ? { ...x, state: 'done' } : x)))
      setUrl('')
    } catch (e) {
      setQueue((q) => q.map((x) => (x.name === url && x.state === 'reading' ? { ...x, state: e.message } : x)))
    }
  }

  return (
    <section className="rounded-[16px] border p-4" style={panel} aria-label="Sources">
      <div className="flex items-center justify-between">
        <h2 className="text-[14px] font-semibold">Sources</h2>
        <button type="button" onClick={() => setAdding((a) => !a)} className="btn btn-outline control-sm">
          {adding ? 'Done' : 'Add'}
        </button>
      </div>

      {adding && (
        <div className="mt-3 rounded-[12px] p-3" style={{ background: 'var(--surface-sunken)' }}>
          <div className="mb-3 flex gap-1">
            {[
              ['upload', 'Upload'],
              ['paste', 'Paste'],
              ['link', 'Link'],
            ].map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setMode(k)}
                className="rounded-[8px] px-2.5 py-1 text-[12.5px] font-medium"
                style={mode === k ? { background: 'var(--surface)', color: 'var(--text)' } : { color: 'var(--text-muted)' }}
              >
                {label}
              </button>
            ))}
          </div>
          {mode === 'upload' && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                className="flex w-full flex-col items-center gap-1 rounded-[10px] border border-dashed px-3 py-5 text-center text-[13px] transition-colors hover:bg-[var(--surface)]"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-body)' }}
              >
                <span className="font-medium">{busy ? 'Reading…' : 'Choose files'}</span>
                <span className="text-[11.5px]" style={{ color: 'var(--text-faint)' }}>
                  PDFs, photos of notes, text files
                </span>
              </button>
              <input
                ref={fileRef}
                type="file"
                multiple
                accept="application/pdf,image/png,image/jpeg,image/webp,image/gif,.txt,.md,.csv,text/plain"
                className="hidden"
                onChange={(e) => {
                  const files = [...(e.target.files || [])].slice(0, 10)
                  e.target.value = ''
                  upload(files)
                }}
              />
            </>
          )}
          {mode === 'paste' && (
            <div className="flex flex-col gap-2">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (optional)" className="rounded-[8px] border px-2.5 py-1.5 text-[13px]" style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }} />
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} placeholder="Paste your notes here" className="rounded-[8px] border px-2.5 py-2 text-[13px]" style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }} />
              <button type="button" disabled={text.trim().length < 20} onClick={submitPaste} className="btn btn-solid control-sm self-end disabled:opacity-40">
                Add notes
              </button>
            </div>
          )}
          {mode === 'link' && (
            <div className="flex flex-col gap-2">
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" inputMode="url" className="rounded-[8px] border px-2.5 py-1.5 text-[13px]" style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }} />
              <button type="button" disabled={!/^https:\/\/\S+\.\S+/.test(url.trim()) || busy} onClick={submitLink} className="btn btn-solid control-sm self-end disabled:opacity-40">
                Add page
              </button>
            </div>
          )}
          {error && <p className="mt-2 text-[12.5px] text-[var(--status-weak)]">{error}</p>}
          {queue.filter((q) => q.state !== 'done').map((q, i) => (
            <p key={i} className="mt-2 truncate text-[12px]" style={{ color: q.state === 'reading' ? 'var(--text-muted)' : 'var(--status-weak)' }}>
              {q.state === 'reading' ? `Reading ${q.name}…` : q.state}
            </p>
          ))}
        </div>
      )}

      {sources.length === 0 ? (
        !adding && (
          <p className="mt-3 text-[13px]" style={{ color: 'var(--text-muted)' }}>
            Nothing yet. Add notes, a PDF, photos or a link.
          </p>
        )
      ) : (
        <ul className="mt-3 flex flex-col">
          {sources.map((s) => (
            <li key={s.id} className="group flex items-center gap-2 rounded-[9px] px-1.5 py-1.5 hover:bg-[var(--surface-sunken)]">
              <input type="checkbox" checked={s.enabled} onChange={() => onToggle(s)} aria-label={`Use ${s.name}`} className="h-3.5 w-3.5 shrink-0 accent-[var(--brand)]" />
              <button type="button" onClick={() => onOpen(s.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left" style={{ color: s.enabled ? 'var(--text)' : 'var(--text-faint)' }} title={`${KIND_LABEL[s.kind]}: ${s.name}`}>
                <KindIcon kind={s.kind} />
                <span className="truncate text-[13px]">{s.name}</span>
              </button>
              <button type="button" onClick={() => onDelete(s)} aria-label={`Remove ${s.name}`} className="shrink-0 rounded px-1 text-[15px] leading-none opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100" style={{ color: 'var(--text-faint)' }}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {sources.length > 0 && (
        <p className="mt-2 text-[11.5px]" style={{ color: 'var(--text-faint)' }}>
          Untick a source and Syllabi leaves it out.
        </p>
      )}
    </section>
  )
}

function SourceText({ supabase, source, onClose }) {
  const [text, setText] = useState(null)
  useEffect(() => {
    let live = true
    supabase
      .from('notebook_sources')
      .select('content')
      .eq('id', source.id)
      .maybeSingle()
      .then(({ data }) => live && setText(data?.content || ''))
    return () => {
      live = false
    }
  }, [supabase, source.id])
  return (
    <Opened eyebrow={KIND_LABEL[source.kind]} title={source.name} onClose={onClose}>
      {source.url && (
        <a href={source.url} target="_blank" rel="noreferrer noopener" className="mb-3 block truncate text-[12.5px] text-[var(--brand)] hover:underline">
          {source.url}
        </a>
      )}
      {text === null ? (
        <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
          Opening…
        </p>
      ) : (
        <Rich text={text} className="text-[14px] leading-relaxed" />
      )}
    </Opened>
  )
}

function Opened({ eyebrow, title, onClose, children }) {
  return (
    <section className="rounded-[16px] border p-5 sm:p-6" style={panel}>
      <div className="mb-5 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11.5px] font-medium" style={{ color: 'var(--text-faint)' }}>
            {eyebrow}
          </p>
          <h2 className="mt-0.5 text-[18px] font-semibold tracking-[-0.015em]">{title}</h2>
        </div>
        <button type="button" onClick={onClose} className="btn btn-quiet control-sm shrink-0">
          Back to chat
        </button>
      </div>
      {children}
    </section>
  )
}

/* ------------------------------------------------------------------- ask */

function Ask({ chat, setChat, post, ready, onCite }) {
  const [input, setInput] = useState('')
  const [pending, setPending] = useState(null)
  const [error, setError] = useState('')
  const end = useRef(null)

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [chat.length, pending])

  const send = async (text) => {
    const message = (text ?? input).trim()
    if (!message || pending) return
    setError('')
    setInput('')
    setPending(message)
    try {
      const json = await post('ask', { message })
      setChat(json.chat)
    } catch (e) {
      setError(e.message)
      setInput(message)
    }
    setPending(null)
  }

  return (
    <section className="flex min-h-[60vh] flex-col rounded-[16px] border" style={panel} aria-label="Ask your sources">
      <div className="flex-1 overflow-y-auto p-5 sm:p-6">
        {chat.length === 0 && !pending ? (
          <div className="flex h-full flex-col items-center justify-center py-10 text-center">
            <p className="text-[17px] font-semibold tracking-[-0.015em]">Ask your sources</p>
            <p className="mt-1.5 max-w-sm text-[13.5px]" style={{ color: 'var(--text-muted)' }}>
              {ready ? 'Answers come only from what you added, with the source each point came from.' : 'Add a source first: notes, a PDF, photos or a link.'}
            </p>
            {ready && (
              <div className="mt-5 flex max-w-md flex-wrap justify-center gap-2">
                {STARTERS.map((s) => (
                  <button key={s} type="button" onClick={() => send(s)} className="rounded-full border px-3 py-1.5 text-[12.5px] transition-colors hover:bg-[var(--surface-sunken)]" style={{ borderColor: 'var(--border-strong)', color: 'var(--text-body)' }}>
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {chat.map((m, i) =>
              m.role === 'user' ? (
                <p key={i} className="max-w-[85%] self-end rounded-[14px] px-4 py-2.5 text-[14px]" style={{ background: 'var(--brand-tint)' }}>
                  {m.text}
                </p>
              ) : (
                <div key={i} className="text-[14.5px] leading-relaxed" style={{ color: 'var(--text-body)' }}>
                  <Rich text={m.text} sources={m.cites} onCite={onCite} />
                </div>
              )
            )}
            {pending && (
              <>
                <p className="max-w-[85%] self-end rounded-[14px] px-4 py-2.5 text-[14px]" style={{ background: 'var(--brand-tint)' }}>
                  {pending}
                </p>
                <p className="text-[13.5px]" style={{ color: 'var(--text-muted)' }}>
                  Reading your sources…
                </p>
              </>
            )}
            <div ref={end} />
          </div>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
        className="flex items-end gap-2 border-t p-3"
        style={{ borderColor: 'var(--border)' }}
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value.slice(0, 2000))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send()
            }
          }}
          rows={1}
          disabled={!ready}
          placeholder={ready ? 'Ask about your sources' : 'Add a source to start'}
          className="max-h-40 min-h-[40px] flex-1 resize-none rounded-[10px] border px-3 py-2.5 text-[14px]"
          style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }}
        />
        <button type="submit" disabled={!ready || !input.trim() || !!pending} className="btn btn-solid control-md disabled:opacity-40">
          Ask
        </button>
      </form>
      {error && <p className="px-4 pb-3 text-[12.5px] text-[var(--status-weak)]">{error}</p>}
    </section>
  )
}

/* ------------------------------------------------------------------ make */

function Make({ items, post, ready, onMade, onOpen, onDelete, openId }) {
  const [making, setMaking] = useState(null)
  const [focus, setFocus] = useState('')
  const [error, setError] = useState('')

  const make = async (kind) => {
    setError('')
    setMaking(kind)
    try {
      const json = await post('make', { kind, focus: focus.trim() })
      onMade(json.item)
    } catch (e) {
      setError(e.message)
    }
    setMaking(null)
  }

  return (
    <section className="rounded-[16px] border p-4" style={panel} aria-label="Make from your sources">
      <h2 className="text-[14px] font-semibold">Make</h2>
      <p className="mt-0.5 text-[12px]" style={{ color: 'var(--text-faint)' }}>
        From your ticked sources
      </p>
      <input
        value={focus}
        onChange={(e) => setFocus(e.target.value.slice(0, 200))}
        placeholder="Only about… (optional)"
        className="mt-3 w-full rounded-[8px] border px-2.5 py-1.5 text-[12.5px]"
        style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }}
      />
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        {MADE_ORDER.map((k) => (
          <button
            key={k}
            type="button"
            disabled={!ready || !!making}
            onClick={() => make(k)}
            className="flex flex-col items-start rounded-[11px] border px-3 py-2.5 text-left transition-colors enabled:hover:bg-[var(--surface-sunken)] disabled:opacity-50"
            style={{ borderColor: making === k ? 'var(--brand)' : 'var(--border-strong)' }}
          >
            <span className="text-[13px] font-semibold">{making === k ? 'Making…' : KINDS[k].title}</span>
            <span className="mt-0.5 text-[11px] leading-snug" style={{ color: 'var(--text-faint)' }}>
              {KINDS[k].line}
            </span>
          </button>
        ))}
      </div>
      {error && <p className="mt-2 text-[12.5px] text-[var(--status-weak)]">{error}</p>}

      {items.length > 0 && (
        <>
          <h3 className="mt-5 text-[12px] font-semibold" style={{ color: 'var(--text-muted)' }}>
            Made so far
          </h3>
          <ul className="mt-1.5 flex flex-col">
            {items.map((it) => (
              <li key={it.id} className="group flex items-center gap-2 rounded-[9px] px-1.5 py-1.5 hover:bg-[var(--surface-sunken)]" style={openId === it.id ? { background: 'var(--brand-tint)' } : undefined}>
                <button type="button" onClick={() => onOpen(it)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-[13px]">{it.title}</span>
                  <span className="block text-[11px]" style={{ color: 'var(--text-faint)' }}>
                    {KINDS[it.kind]?.title} · {when(it.created_at)}
                  </span>
                </button>
                <button type="button" onClick={() => onDelete(it)} aria-label={`Delete ${it.title}`} className="shrink-0 rounded px-1 text-[15px] leading-none opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100" style={{ color: 'var(--text-faint)' }}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
