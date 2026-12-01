'use client'

import { useEffect, useState } from 'react'
import { Rich } from '@/components/notebooks/ItemViews'
import { Plus, Back, PanelLeft, SourceIcon } from '@/components/notebooks/ui'

/**
 * The sources, each with a tick that decides whether Syllabi uses it, and
 * "Select all" above them. Opening a source shows its text in the panel.
 * Folded, the panel is a rail with the add button and the source icons.
 */

const KIND_LABEL = { pdf: 'PDF', image: 'Photo', text: 'Text file', paste: 'Pasted text', link: 'Web page' }

export const panelStyle = { borderColor: 'var(--border)', background: 'var(--surface)' }

export function PanelHead({ title, onFold, foldIcon, children }) {
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 border-b px-4" style={{ borderColor: 'var(--border)' }}>
      <h2 className="flex-1 text-[14px] font-semibold">{title}</h2>
      {children}
      {onFold && (
        <button type="button" onClick={onFold} aria-label={`Fold ${title}`} className="hidden h-8 w-8 place-items-center rounded-[8px] transition-colors hover:bg-[var(--surface-sunken)] lg:grid" style={{ color: 'var(--text-muted)' }}>
          {foldIcon}
        </button>
      )}
    </div>
  )
}

function Tick({ on, onChange, label }) {
  return (
    <input type="checkbox" checked={on} onChange={onChange} aria-label={label} className="h-4 w-4 shrink-0 cursor-pointer rounded accent-[var(--brand)]" />
  )
}

export default function SourcesPanel({ supabase, sources, folded, onFold, onAdd, onEnable, onRemove, openId, onOpen }) {
  const open = sources.find((s) => s.id === openId)
  const allOn = sources.length > 0 && sources.every((s) => s.enabled)

  if (folded) {
    return (
      <section className="hidden w-full flex-col items-center gap-2 rounded-[18px] border py-3 lg:flex" style={panelStyle} aria-label="Sources">
        <button type="button" onClick={onFold} aria-label="Open sources" className="grid h-9 w-9 place-items-center rounded-[9px] hover:bg-[var(--surface-sunken)]" style={{ color: 'var(--text-muted)' }}>
          <PanelLeft />
        </button>
        <button type="button" onClick={onAdd} aria-label="Add sources" className="grid h-9 w-9 place-items-center rounded-full hover:bg-[var(--surface-sunken)]" style={{ color: 'var(--brand)' }}>
          <Plus />
        </button>
        {sources.map((s) => (
          <span key={s.id} title={s.name} className="grid h-8 w-8 place-items-center" style={{ color: s.enabled ? 'var(--text-muted)' : 'var(--text-faint)', opacity: s.enabled ? 1 : 0.5 }}>
            <SourceIcon kind={s.kind} size={15} />
          </span>
        ))}
      </section>
    )
  }

  if (open) return <SourceView supabase={supabase} source={open} onBack={() => onOpen(null)} />

  return (
    <section className="flex min-h-0 w-full min-w-0 flex-col rounded-[18px] border" style={panelStyle} aria-label="Sources">
      <PanelHead title="Sources" onFold={onFold} foldIcon={<PanelLeft />} />
      <div className="px-3 pt-3">
        <button type="button" onClick={onAdd} className="flex h-10 w-full items-center justify-center gap-2 rounded-full border text-[13.5px] font-medium transition-colors hover:bg-[var(--surface-sunken)]" style={{ borderColor: 'var(--border-strong)' }}>
          <Plus />
          Add sources
        </button>
      </div>

      {sources.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <span className="grid h-11 w-11 place-items-center rounded-full" style={{ background: 'var(--surface-sunken)', color: 'var(--text-faint)' }}>
            <SourceIcon kind="pdf" size={20} />
          </span>
          <p className="mt-3 text-[13.5px] font-medium">Your sources will show here</p>
          <p className="mt-1 text-[12.5px]" style={{ color: 'var(--text-faint)' }}>
            Add notes, PDFs, photos of notes or a web page.
          </p>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-[10px] px-2 py-2 text-[12.5px] font-medium" style={{ color: 'var(--text-muted)' }}>
            <span className="flex-1">Select all sources</span>
            <Tick on={allOn} onChange={() => onEnable(sources.map((s) => s.id), !allOn)} label="Select all sources" />
          </label>
          <ul className="flex flex-col">
            {sources.map((s) => (
              <li key={s.id} className="group flex items-center gap-2 rounded-[10px] px-2 py-2 transition-colors hover:bg-[var(--surface-sunken)]">
                <span style={{ color: s.enabled ? 'var(--brand)' : 'var(--text-faint)' }}>
                  <SourceIcon kind={s.kind} />
                </span>
                <button type="button" onClick={() => onOpen(s.id)} title={s.name} className="min-w-0 flex-1 truncate text-left text-[13.5px]" style={{ color: s.enabled ? 'var(--text)' : 'var(--text-faint)' }}>
                  {s.name}
                </button>
                <button type="button" onClick={() => onRemove(s)} aria-label={`Remove ${s.name}`} className="shrink-0 rounded px-1 text-[16px] leading-none opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100" style={{ color: 'var(--text-faint)' }}>
                  ×
                </button>
                <Tick on={s.enabled} onChange={() => onEnable([s.id], !s.enabled)} label={`Use ${s.name}`} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function SourceView({ supabase, source, onBack }) {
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
    <section className="flex min-h-0 w-full min-w-0 flex-col rounded-[18px] border" style={panelStyle} aria-label={source.name}>
      <div className="flex h-12 shrink-0 items-center gap-2 border-b px-2" style={{ borderColor: 'var(--border)' }}>
        <button type="button" onClick={onBack} aria-label="Back to sources" className="grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--surface-sunken)]">
          <Back />
        </button>
        <span className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
          Sources
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <p className="text-[11.5px] font-medium" style={{ color: 'var(--text-faint)' }}>
          {KIND_LABEL[source.kind]}
        </p>
        <h3 className="mt-0.5 text-[16px] font-semibold leading-snug">{source.name}</h3>
        {source.url && (
          <a href={source.url} target="_blank" rel="noreferrer noopener" className="mt-1 block truncate text-[12.5px] text-[var(--brand)] hover:underline">
            {source.url}
          </a>
        )}
        <div className="mt-4 text-[13.5px] leading-relaxed" style={{ color: 'var(--text-body)' }}>
          {text === null ? 'Opening…' : <Rich text={text} />}
        </div>
      </div>
    </section>
  )
}
