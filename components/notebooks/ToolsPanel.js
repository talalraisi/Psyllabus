'use client'

import { useEffect, useRef, useState } from 'react'
import { KINDS } from '@/lib/notebooks'
import { ItemView, Rich } from '@/components/notebooks/ItemViews'
import { PanelHead, panelStyle } from '@/components/notebooks/SourcesPanel'
import { Back, Pencil, Plus, PanelRight, ToolIcon, TOOLS, tint, ago } from '@/components/notebooks/ui'

/**
 * Study tools: a tile for each thing Syllabi can make from the ticked
 * sources (tap to make it; the pencil narrows it to one part first), then
 * everything made so far and your notes, newest first. Opening one shows it
 * here, with the panel widened to fit.
 */

const ORDER = ['guide', 'quiz', 'cards', 'lesson', 'map']
const LABEL = { ...Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.title])), note: 'Note' }

function Customise({ kind, onMake, onClose }) {
  const [focus, setFocus] = useState('')
  const ref = useRef(null)
  useEffect(() => {
    const away = (e) => !ref.current?.contains(e.target) && onClose()
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [onClose])
  return (
    <div ref={ref} className="absolute left-0 right-0 top-full z-20 mt-1.5 rounded-[14px] border p-3 shadow-[var(--shadow-raised)]" style={{ borderColor: 'var(--border-strong)', background: 'var(--surface)' }}>
      <p className="text-[12.5px] font-semibold">Customise {LABEL[kind].toLowerCase()}</p>
      <p className="mt-0.5 text-[11.5px]" style={{ color: 'var(--text-faint)' }}>
        What should it focus on?
      </p>
      <textarea
        autoFocus
        rows={2}
        value={focus}
        onChange={(e) => setFocus(e.target.value.slice(0, 200))}
        placeholder="Only chapter 3, the Calvin cycle, the harder parts…"
        className="mt-2 w-full rounded-[10px] border px-3 py-2 text-[13px]"
        style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }}
      />
      <div className="mt-2 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="btn btn-quiet control-sm">
          Cancel
        </button>
        <button type="button" onClick={() => onMake(focus.trim())} className="btn btn-solid control-sm">
          Make it
        </button>
      </div>
    </div>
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
  // A note saved from the chat keeps its citations, so it reads as written.
  const fromChat = (item.content?.sources || []).length > 0
  return (
    <div className="flex flex-col gap-3">
      <input
        value={title}
        onChange={(e) => {
          setTitle(e.target.value)
          save({ title: e.target.value.trim().slice(0, 150) || 'Note' })
        }}
        className="rounded-[8px] border-0 bg-transparent px-0 text-[18px] font-semibold outline-none"
        aria-label="Note title"
      />
      {fromChat ? (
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
          placeholder="Write anything: what to revise, what confused you, a summary in your own words."
          className="w-full resize-y rounded-[12px] border px-4 py-3 text-[14px] leading-relaxed"
          style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }}
        />
      )}
    </div>
  )
}

export default function ToolsPanel({ items, ready, folded, onFold, post, onMade, open, onOpen, onClose, onDelete, onUpdate, onNewNote, onCite, onAddToDeck }) {
  const [making, setMaking] = useState([]) // kinds in progress
  const [custom, setCustom] = useState(null)
  const [error, setError] = useState('')

  const make = async (kind, focus = '') => {
    setCustom(null)
    setError('')
    setMaking((m) => [...m, kind])
    try {
      const json = await post('make', { kind, focus })
      onMade(json.item)
    } catch (e) {
      setError(e.message)
    }
    setMaking((m) => m.filter((k, i) => !(k === kind && i === m.indexOf(kind))))
  }

  if (folded) {
    return (
      <section className="hidden w-full flex-col items-center gap-2 rounded-[18px] border py-3 lg:flex" style={panelStyle} aria-label="Study tools">
        <button type="button" onClick={onFold} aria-label="Open study tools" className="grid h-9 w-9 place-items-center rounded-[9px] hover:bg-[var(--surface-sunken)]" style={{ color: 'var(--text-muted)' }}>
          <PanelRight />
        </button>
        {ORDER.map((k) => (
          <button key={k} type="button" disabled={!ready} onClick={() => make(k)} title={`Make a ${LABEL[k].toLowerCase()}`} className="grid h-9 w-9 place-items-center rounded-[10px] disabled:opacity-40" style={{ background: tint(TOOLS[k].hue), color: TOOLS[k].hue }}>
            <ToolIcon kind={k} size={16} />
          </button>
        ))}
      </section>
    )
  }

  if (open) {
    const hue = TOOLS[open.kind]?.hue
    return (
      <section className="flex min-h-0 w-full min-w-0 flex-col rounded-[18px] border" style={panelStyle} aria-label={open.title}>
        <div className="flex h-12 shrink-0 items-center gap-2 border-b px-2" style={{ borderColor: 'var(--border)' }}>
          <button type="button" onClick={onClose} aria-label="Back to study tools" className="grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--surface-sunken)]">
            <Back />
          </button>
          <span className="flex-1 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
            Study tools <span style={{ color: 'var(--text-faint)' }}>›</span> {LABEL[open.kind]}
          </span>
          <button type="button" onClick={() => onDelete(open)} className="rounded-[8px] px-2 py-1 text-[12px] font-medium hover:bg-[var(--surface-sunken)]" style={{ color: 'var(--text-faint)' }}>
            Delete
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          {open.kind === 'note' ? (
            <NoteEditor key={open.id} item={open} onUpdate={onUpdate} />
          ) : (
            <>
              <div className="mb-5 flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px]" style={{ background: tint(hue), color: hue }}>
                  <ToolIcon kind={open.kind} />
                </span>
                <div className="min-w-0">
                  <h3 className="text-[17px] font-semibold leading-snug tracking-[-0.015em]">{open.title}</h3>
                  <p className="text-[12px]" style={{ color: 'var(--text-faint)' }}>
                    {open.content?.focus ? `Focus: ${open.content.focus}` : `From ${open.content?.sources?.length || 0} source${open.content?.sources?.length === 1 ? '' : 's'}`} · {ago(open.created_at)}
                  </p>
                </div>
              </div>
              <ItemView key={open.id} item={open} onCite={onCite} onAddToDeck={onAddToDeck} />
            </>
          )}
        </div>
      </section>
    )
  }

  return (
    <section className="flex min-h-0 w-full min-w-0 flex-col rounded-[18px] border" style={panelStyle} aria-label="Study tools">
      <PanelHead title="Study tools" onFold={onFold} foldIcon={<PanelRight />} />
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 pt-3">
        <div className="grid grid-cols-2 gap-2">
          {ORDER.map((k) => {
            const hue = TOOLS[k].hue
            const busy = making.includes(k)
            return (
              <div key={k} className={`relative ${k === 'guide' ? 'col-span-2' : ''}`}>
                <button
                  type="button"
                  disabled={!ready || busy}
                  onClick={() => make(k)}
                  className="flex w-full items-center gap-2.5 rounded-[14px] px-3 py-3 pr-9 text-left transition-[filter] enabled:hover:brightness-[0.96] disabled:opacity-50"
                  style={{ background: tint(hue) }}
                >
                  <span style={{ color: hue }}>
                    <ToolIcon kind={k} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13.5px] font-semibold">{busy ? 'Making…' : LABEL[k]}</span>
                    {k === 'guide' && (
                      <span className="block text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                        {KINDS[k].line}
                      </span>
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={!ready || busy}
                  onClick={() => setCustom(custom === k ? null : k)}
                  aria-label={`Customise ${LABEL[k]}`}
                  className="absolute right-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full transition-colors hover:bg-[var(--surface)] disabled:opacity-40"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Pencil />
                </button>
                {custom === k && <Customise kind={k} onMake={(focus) => make(k, focus)} onClose={() => setCustom(null)} />}
              </div>
            )
          })}
        </div>
        {!ready && (
          <p className="mt-3 text-[12px]" style={{ color: 'var(--text-faint)' }}>
            Add or tick a source to make these.
          </p>
        )}
        {error && <p className="mt-3 text-[12.5px] text-[var(--status-weak)]">{error}</p>}

        <div className="mt-4 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
          {making.length === 0 && items.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-[13px] font-medium">What you make is kept here</p>
              <p className="mt-1 text-[12px]" style={{ color: 'var(--text-faint)' }}>
                Tap a tool above, or save an answer from the chat as a note.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col">
              {making.map((k, i) => (
                <li key={`m-${i}`} className="flex items-center gap-3 rounded-[12px] px-2 py-2.5">
                  <span className="grid h-9 w-9 shrink-0 animate-pulse place-items-center rounded-[10px]" style={{ background: tint(TOOLS[k].hue), color: TOOLS[k].hue }}>
                    <ToolIcon kind={k} size={16} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium">Making a {LABEL[k].toLowerCase()}…</span>
                    <span className="block text-[11.5px]" style={{ color: 'var(--text-faint)' }}>
                      Reading your sources
                    </span>
                  </span>
                </li>
              ))}
              {items.map((it) => {
                const hue = TOOLS[it.kind]?.hue || TOOLS.note.hue
                return (
                  <li key={it.id} className="group flex items-center gap-3 rounded-[12px] px-2 py-2 transition-colors hover:bg-[var(--surface-sunken)]">
                    <button type="button" onClick={() => onOpen(it)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px]" style={{ background: tint(hue), color: hue }}>
                        <ToolIcon kind={it.kind} size={16} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-medium">{it.title}</span>
                        <span className="block text-[11.5px]" style={{ color: 'var(--text-faint)' }}>
                          {LABEL[it.kind]} · {ago(it.created_at)}
                        </span>
                      </span>
                    </button>
                    <button type="button" onClick={() => onDelete(it)} aria-label={`Delete ${it.title}`} className="shrink-0 rounded px-1 text-[16px] leading-none opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100" style={{ color: 'var(--text-faint)' }}>
                      ×
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
      <div className="flex shrink-0 justify-center border-t px-3 py-3" style={{ borderColor: 'var(--border)' }}>
        <button type="button" onClick={onNewNote} className="flex h-10 items-center gap-2 rounded-full px-5 text-[13.5px] font-medium" style={{ background: 'var(--text)', color: 'var(--bg)' }}>
          <Plus />
          Add note
        </button>
      </div>
    </section>
  )
}
