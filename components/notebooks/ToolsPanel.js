'use client'

import { useEffect, useRef, useState } from 'react'
import { KINDS } from '@/lib/notebooks'
import { ItemView, Rich } from '@/components/notebooks/ItemViews'
import { PanelHead } from '@/components/notebooks/SourcesPanel'
import { Back, Plus, ToolIcon, ago } from '@/components/notebooks/ui'

/**
 * Study tools: what Syllabi can make from the sources in use, one per row,
 * with an optional focus that applies to whichever you make next. Below,
 * everything made and every note, newest first. Opening one shows it here,
 * with the column widened to fit.
 */

const ORDER = ['quiz', 'cards', 'lesson', 'guide', 'map']
const LABEL = { ...Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.title])), note: 'Note' }

function IconBox({ kind, size = 34, busy = false }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-[10px] ${busy ? 'animate-pulse' : ''}`} style={{ width: size, height: size, background: 'var(--brand-tint)', color: 'var(--brand)' }}>
      <ToolIcon kind={kind} size={Math.round(size * 0.5)} />
    </span>
  )
}

function NoteEditor({ item, onUpdate }) {
  const [title, setTitle] = useState(item.title)
  const [text, setText] = useState(item.content?.text || '')
  const timer = useRef(null)
  const save = (patch) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => onUpdate(item, patch), 600)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  // A note kept from Ask keeps its citations, so it reads as it was written.
  const fromAsk = (item.content?.sources || []).length > 0
  return (
    <div className="flex flex-col gap-3">
      <input
        value={title}
        onChange={(e) => {
          setTitle(e.target.value)
          save({ title: e.target.value.trim().slice(0, 150) || 'Note' })
        }}
        className="border-0 bg-transparent px-0 text-[18px] font-semibold outline-none"
        aria-label="Note title"
      />
      {fromAsk ? (
        <div className="text-[14.5px] leading-[1.7]" style={{ color: 'var(--text-body)' }}>
          <Rich text={text} sources={item.content.sources} />
        </div>
      ) : (
        <textarea
          autoFocus={!text}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            save({ content: { ...item.content, text: e.target.value.slice(0, 20000) } })
          }}
          rows={14}
          placeholder="Anything worth remembering: what to revise, what confused you, a summary in your own words."
          className="w-full resize-y rounded-[12px] border px-4 py-3 text-[14px] leading-relaxed"
          style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }}
        />
      )}
    </div>
  )
}

export default function ToolsPanel({ items, ready, folded, onFold, post, onMade, open, onOpen, onClose, onDelete, onUpdate, onNewNote, onCite, onAddToDeck }) {
  const [making, setMaking] = useState([])
  const [focus, setFocus] = useState('')
  const [error, setError] = useState('')

  const make = async (kind) => {
    setError('')
    setMaking((m) => [...m, kind])
    try {
      const json = await post('make', { kind, focus: focus.trim() })
      onMade(json.item)
    } catch (e) {
      setError(e.message)
    }
    setMaking((m) => {
      const i = m.indexOf(kind)
      return m.filter((_, j) => j !== i)
    })
  }

  if (folded) {
    return (
      <section className="flex w-full flex-col items-center gap-1.5 py-3" aria-label="Study tools">
        <button type="button" onClick={onFold} title="Show study tools" className="mb-1 grid h-9 w-9 place-items-center rounded-[10px] text-[11px] font-semibold tabular-nums hover:bg-[var(--surface-sunken)]" style={{ color: 'var(--brand)' }}>
          {items.length}
        </button>
        {ORDER.map((k) => (
          <button key={k} type="button" disabled={!ready} onClick={() => make(k)} title={`Make ${LABEL[k].toLowerCase()}`} className="disabled:opacity-40">
            <IconBox kind={k} size={30} busy={making.includes(k)} />
          </button>
        ))}
      </section>
    )
  }

  if (open) {
    return (
      <section className="flex min-h-0 w-full min-w-0 flex-col" aria-label={open.title}>
        <div className="flex h-11 shrink-0 items-center gap-1 px-2">
          <button type="button" onClick={onClose} className="flex h-8 items-center gap-1 rounded-[8px] px-2 text-[12.5px] font-medium hover:bg-[var(--surface-sunken)]" style={{ color: 'var(--text-muted)' }}>
            <Back size={14} />
            Study tools
          </button>
          <span className="flex-1" />
          <button type="button" onClick={() => onDelete(open)} className="rounded-[8px] px-2 py-1 text-[12px] font-medium hover:bg-[var(--surface-sunken)]" style={{ color: 'var(--text-faint)' }}>
            Delete
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
          {open.kind === 'note' ? (
            <NoteEditor key={open.id} item={open} onUpdate={onUpdate} />
          ) : (
            <>
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--text-faint)' }}>
                {LABEL[open.kind]}
                {open.content?.focus ? ` · ${open.content.focus}` : ''}
              </p>
              <h3 className="mb-5 mt-1 text-[18px] font-semibold leading-snug tracking-[-0.015em]">{open.title}</h3>
              <ItemView key={open.id} item={open} onCite={onCite} onAddToDeck={onAddToDeck} />
            </>
          )}
        </div>
      </section>
    )
  }

  return (
    <section className="flex min-h-0 w-full min-w-0 flex-col" aria-label="Study tools">
      <PanelHead title="Study tools">
        {onFold && (
          <button type="button" onClick={onFold} className="hidden rounded-[8px] px-2 py-1 text-[12px] font-medium hover:bg-[var(--surface-sunken)] lg:block" style={{ color: 'var(--text-faint)' }}>
            Hide
          </button>
        )}
      </PanelHead>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        <label className="mx-1 mb-2 flex items-center gap-2 rounded-[10px] border px-3 py-2" style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }}>
          <span className="shrink-0 text-[12px] font-medium" style={{ color: 'var(--text-faint)' }}>
            Focus on
          </span>
          <input value={focus} onChange={(e) => setFocus(e.target.value.slice(0, 200))} placeholder="everything" className="min-w-0 flex-1 bg-transparent text-[13px] outline-none" />
        </label>
        <ul className="flex flex-col">
          {ORDER.map((k) => {
            const busy = making.includes(k)
            return (
              <li key={k}>
                <button
                  type="button"
                  disabled={!ready || busy}
                  onClick={() => make(k)}
                  className="group flex w-full items-center gap-3 rounded-[12px] px-2 py-2 text-left transition-colors enabled:hover:bg-[var(--surface-sunken)] disabled:opacity-50"
                >
                  <IconBox kind={k} busy={busy} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-semibold">{busy ? `Making ${LABEL[k].toLowerCase()}…` : LABEL[k]}</span>
                    <span className="block truncate text-[11.5px]" style={{ color: 'var(--text-faint)' }}>
                      {KINDS[k].line}
                    </span>
                  </span>
                  <span className="shrink-0 text-[12px] font-semibold opacity-0 transition-opacity group-hover:opacity-100" style={{ color: 'var(--brand)' }}>
                    Make
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        {!ready && (
          <p className="mx-2 mt-1 text-[12px]" style={{ color: 'var(--text-faint)' }}>
            Add a source, or turn one on, to make these.
          </p>
        )}
        {error && <p className="mx-2 mt-2 text-[12.5px] text-[var(--status-weak)]">{error}</p>}

        <div className="mx-1 mt-4 flex items-center justify-between border-t pt-4" style={{ borderColor: 'var(--border)' }}>
          <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--text-faint)' }}>
            Kept here
          </h3>
          <button type="button" onClick={onNewNote} className="flex items-center gap-1 rounded-[8px] px-2 py-1 text-[12px] font-medium hover:bg-[var(--surface-sunken)]" style={{ color: 'var(--brand)' }}>
            <Plus size={13} />
            Note
          </button>
        </div>
        {items.length === 0 ? (
          <p className="mx-2 mt-2 text-[12.5px]" style={{ color: 'var(--text-faint)' }}>
            Everything you make, and answers you keep, is saved here.
          </p>
        ) : (
          <ul className="mt-1 flex flex-col">
            {items.map((it) => (
              <li key={it.id} className="group flex items-center gap-2 rounded-[10px] px-2 py-1.5 transition-colors hover:bg-[var(--surface-sunken)]">
                <button type="button" onClick={() => onOpen(it)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                  <span style={{ color: 'var(--brand)' }}>
                    <ToolIcon kind={it.kind} size={15} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px]">{it.title}</span>
                    <span className="block text-[11px]" style={{ color: 'var(--text-faint)' }}>
                      {LABEL[it.kind]} · {ago(it.created_at)}
                    </span>
                  </span>
                </button>
                <button type="button" onClick={() => onDelete(it)} aria-label={`Delete ${it.title}`} className="shrink-0 rounded px-1 text-[16px] leading-none opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100" style={{ color: 'var(--text-faint)' }}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
