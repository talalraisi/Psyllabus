'use client'

import { useEffect, useState } from 'react'
import { Rich } from '@/components/notebooks/ItemViews'
import { Plus, Back, SourceIcon } from '@/components/notebooks/ui'

/**
 * The sources. A round tick on each says whether Syllabi uses it; "Use all"
 * and "Use none" set them together. Opening a source reads it in place.
 * Folded on a computer, it is a narrow strip of the source icons.
 */

export const KIND_LABEL = { pdf: 'PDF', image: 'Photo of notes', text: 'Text file', paste: 'Pasted notes', link: 'Web page', video: 'YouTube video' }

/** A column's label, in the app's small capitals, with whatever sits beside it. */
export function PanelHead({ title, children }) {
  return (
    <div className="flex h-11 shrink-0 items-center gap-2 px-4">
      <h2 className="flex-1 text-[10.5px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--text-faint)' }}>
        {title}
      </h2>
      {children}
    </div>
  )
}

/** Ticked or not: whether Syllabi reads this source. */
export function Toggle({ on, onChange, label, mixed = false }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={mixed ? 'mixed' : on}
      aria-label={label}
      title={on ? 'Used by Syllabi. Untick to leave it out.' : 'Left out. Tick to use it.'}
      onClick={onChange}
      className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] border-[1.5px] transition-colors"
      style={{ borderColor: on || mixed ? 'var(--brand)' : 'var(--text-faint)', background: on ? 'var(--brand)' : 'transparent' }}
    >
      {mixed && !on && <span className="h-[2px] w-2 rounded-full" style={{ background: 'var(--brand)' }} />}
      {on && (
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      )}
    </button>
  )
}

export default function SourcesPanel({ supabase, sources, folded, onFold, onAdd, onEnable, onRemove, openId, onOpen }) {
  const open = sources.find((s) => s.id === openId)
  const allOn = sources.length > 0 && sources.every((s) => s.enabled)
  const used = sources.filter((s) => s.enabled).length

  if (folded) {
    return (
      <section className="flex w-full flex-col items-center gap-1.5 py-3" aria-label="Sources">
        <button type="button" onClick={onFold} title="Show sources" className="mb-1 grid h-9 w-9 place-items-center rounded-[10px] text-[11px] font-semibold tabular-nums hover:bg-[var(--surface-sunken)]" style={{ color: 'var(--brand)' }}>
          {used}/{sources.length}
        </button>
        {sources.map((s) => (
          <button key={s.id} type="button" onClick={onFold} title={s.name} className="grid h-8 w-8 place-items-center rounded-[8px] hover:bg-[var(--surface-sunken)]" style={{ color: s.enabled ? 'var(--brand)' : 'var(--text-faint)' }}>
            <SourceIcon kind={s.kind} size={15} />
          </button>
        ))}
      </section>
    )
  }

  if (open) return <SourceView supabase={supabase} source={open} onBack={() => onOpen(null)} />

  return (
    <section className="flex min-h-0 w-full min-w-0 flex-col" aria-label="Sources">
      <PanelHead title="Sources">
        {onFold && (
          <button type="button" onClick={onFold} className="hidden rounded-[8px] px-2 py-1 text-[12px] font-medium hover:bg-[var(--surface-sunken)] lg:block" style={{ color: 'var(--text-faint)' }}>
            Hide
          </button>
        )}
        <button type="button" onClick={onAdd} className="btn btn-outline control-sm gap-1.5">
          <Plus size={14} />
          Add
        </button>
      </PanelHead>

      {sources.length === 0 ? (
        <button
          type="button"
          onClick={onAdd}
          className="mx-4 mt-1 flex flex-col items-start rounded-[14px] border border-dashed px-4 py-5 text-left transition-colors hover:bg-[var(--surface-sunken)]"
          style={{ borderColor: 'var(--border-strong)' }}
        >
          <span className="text-[13.5px] font-semibold">Start with your own material</span>
          <span className="mt-1 text-[12.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Class notes, a textbook chapter as a PDF, photos of your exercise book, or a revision website.
          </span>
          <span className="mt-3 text-[12.5px] font-semibold" style={{ color: 'var(--brand)' }}>
            Add a source
          </span>
        </button>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          <div className="flex items-center gap-2.5 border-b px-2 pb-2.5 pt-0.5 text-[12.5px]" style={{ borderColor: 'var(--border)' }}>
            <Toggle on={allOn} mixed={used > 0 && !allOn} onChange={() => onEnable(sources.map((s) => s.id), !allOn)} label="Use every source" />
            <span className="flex-1 font-medium">Select all</span>
            <span className="tabular-nums" style={{ color: 'var(--text-faint)' }}>
              {used} of {sources.length} ticked
            </span>
          </div>
          <p className="px-2 pb-1 pt-2 text-[11px]" style={{ color: 'var(--text-faint)' }}>
            Syllabi only reads the ticked ones.
          </p>
          <ul className="flex flex-col gap-0.5">
            {sources.map((s) => (
              <li key={s.id} className="group flex items-start gap-2.5 rounded-[10px] px-2 py-2 transition-colors hover:bg-[var(--surface-sunken)]">
                <span className="pt-0.5">
                  <Toggle on={s.enabled} onChange={() => onEnable([s.id], !s.enabled)} label={`Use ${s.name}`} />
                </span>
                <button type="button" onClick={() => onOpen(s.id)} title={s.name} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-[13.5px] font-medium" style={{ color: s.enabled ? 'var(--text)' : 'var(--text-faint)' }}>
                    {s.name}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-[11.5px]" style={{ color: 'var(--text-faint)' }}>
                    <SourceIcon kind={s.kind} size={12} />
                    {KIND_LABEL[s.kind]}
                  </span>
                </button>
                <button type="button" onClick={() => onRemove(s)} aria-label={`Remove ${s.name}`} className="shrink-0 rounded px-1 text-[16px] leading-none opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100" style={{ color: 'var(--text-faint)' }}>
                  ×
                </button>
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
    <section className="flex min-h-0 w-full min-w-0 flex-col" aria-label={source.name}>
      <div className="flex h-11 shrink-0 items-center gap-1 px-2">
        <button type="button" onClick={onBack} className="flex h-8 items-center gap-1 rounded-[8px] px-2 text-[12.5px] font-medium hover:bg-[var(--surface-sunken)]" style={{ color: 'var(--text-muted)' }}>
          <Back size={14} />
          All sources
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--text-faint)' }}>
          {KIND_LABEL[source.kind]}
        </p>
        <h3 className="mt-1 text-[16px] font-semibold leading-snug">{source.name}</h3>
        {source.url && (
          <a href={source.url} target="_blank" rel="noreferrer noopener" className="mt-1 block truncate text-[12.5px] text-[var(--brand)] hover:underline">
            {source.url}
          </a>
        )}
        <div className="mt-4 border-t pt-4 text-[13.5px] leading-relaxed" style={{ borderColor: 'var(--border)', color: 'var(--text-body)' }}>
          {text === null ? 'Opening…' : <Rich text={text} />}
        </div>
      </div>
    </section>
  )
}
