'use client'

import { useEffect, useRef, useState } from 'react'
import { Rich } from '@/components/notebooks/ItemViews'
import { Send, Pin, Upload } from '@/components/notebooks/ui'
import { Copy, Check } from '@/components/syllabi/icons'
import { PanelHead, panelStyle } from '@/components/notebooks/SourcesPanel'

/**
 * The conversation. It opens on the notebook's overview (what the sources
 * cover, with citations, and questions to start with) and keeps it at the
 * top as the chat grows beneath. Every answer can be saved as a note, which
 * goes to Study tools with the rest.
 */

function Actions({ text, onSave }) {
  const [copied, setCopied] = useState(false)
  const [saved, setSaved] = useState(false)
  return (
    <div className="mt-2 flex gap-1">
      <button
        type="button"
        onClick={async () => {
          if (saved) return
          setSaved(true)
          await onSave()
        }}
        className="flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors hover:bg-[var(--surface-sunken)]"
        style={{ borderColor: 'var(--border-strong)', color: saved ? 'var(--brand)' : 'var(--text-muted)' }}
      >
        {saved ? <Check size={13} /> : <Pin size={13} />}
        {saved ? 'Saved to notes' : 'Save to note'}
      </button>
      <button
        type="button"
        aria-label="Copy"
        onClick={() => {
          navigator.clipboard?.writeText(text.replace(/\[\d{1,2}\]/g, '')).then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          })
        }}
        className="grid h-8 w-8 place-items-center rounded-full transition-colors hover:bg-[var(--surface-sunken)]"
        style={{ color: 'var(--text-muted)' }}
      >
        {copied ? <Check size={14} /> : <Copy size={14} />}
      </button>
    </div>
  )
}

export default function ChatPanel({ notebook, setNotebook, sourceCount, hasSources, writing, post, onAdd, onCite, onSaveNote, onClear }) {
  const [input, setInput] = useState('')
  const [pending, setPending] = useState(null)
  const [error, setError] = useState('')
  const end = useRef(null)
  const box = useRef(null)
  const chat = Array.isArray(notebook.chat) ? notebook.chat : []
  const overview = notebook.overview

  useEffect(() => {
    if (chat.length || pending) end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [chat.length, pending])

  // The box grows with what is typed, up to a limit.
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [input])

  const send = async (text) => {
    const message = (text ?? input).trim()
    if (!message || pending || !sourceCount) return
    setError('')
    setInput('')
    setPending(message)
    try {
      const json = await post('ask', { message })
      setNotebook((n) => ({ ...n, chat: json.chat }))
    } catch (e) {
      setError(e.message)
      setInput(message)
    }
    setPending(null)
  }

  const clear = async () => {
    if (!window.confirm('Clear this conversation? Saved notes stay.')) return
    setNotebook((n) => ({ ...n, chat: [] }))
    await onClear()
  }

  const asked = (i) => chat[i - 1]?.role === 'user' ? chat[i - 1].text : 'Note'

  return (
    <section className="flex min-h-0 w-full min-w-0 flex-col rounded-[18px] border" style={panelStyle} aria-label="Chat">
      <PanelHead title="Chat">
        {chat.length > 0 && (
          <button type="button" onClick={clear} className="rounded-[8px] px-2 py-1 text-[12px] font-medium hover:bg-[var(--surface-sunken)]" style={{ color: 'var(--text-muted)' }}>
            Clear chat
          </button>
        )}
      </PanelHead>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[720px] px-5 py-6 sm:px-8">
          {!hasSources ? (
            <div className="flex flex-col items-center py-16 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-full" style={{ background: 'var(--brand-tint)', color: 'var(--brand)' }}>
                <Upload />
              </span>
              <p className="mt-4 text-[18px] font-semibold tracking-[-0.015em]">Add a source to get started</p>
              <p className="mt-1.5 max-w-sm text-[13.5px]" style={{ color: 'var(--text-muted)' }}>
                Class notes, a PDF chapter, photos of your notebook or a web page.
              </p>
              <button type="button" onClick={onAdd} className="btn btn-solid control-md mt-5">
                Upload a source
              </button>
            </div>
          ) : (
            <>
              {/* The overview: what this notebook is about. */}
              <div className="mb-8">
                <span className="text-[40px] leading-none">{notebook.emoji || '📓'}</span>
                <h1 className="mt-3 text-[clamp(1.5rem,3vw,2rem)] font-semibold leading-tight tracking-[-0.025em]">{notebook.title}</h1>
                <p className="mt-1.5 text-[13px] tabular-nums" style={{ color: 'var(--text-faint)' }}>
                  {sourceCount} source{sourceCount === 1 ? '' : 's'} selected
                </p>
                {writing && !overview ? (
                  <div className="mt-5 flex flex-col gap-2" aria-label="Writing an overview">
                    {[100, 94, 97, 60].map((w, i) => (
                      <span key={i} className="h-3.5 animate-pulse rounded-full" style={{ width: `${w}%`, background: 'var(--surface-sunken)' }} />
                    ))}
                  </div>
                ) : overview ? (
                  <>
                    <div className="mt-5 text-[15px] leading-[1.7]" style={{ color: 'var(--text-body)', opacity: writing ? 0.5 : 1 }}>
                      <Rich text={overview.summary} sources={overview.sources} onCite={onCite} />
                    </div>
                    <Actions text={overview.summary} onSave={() => onSaveNote({ title: `Overview: ${notebook.title}`, text: overview.summary, cites: overview.sources })} />
                  </>
                ) : null}
              </div>

              {chat.length > 0 && (
                <div className="flex flex-col gap-6 border-t pt-6" style={{ borderColor: 'var(--border)' }}>
                  {chat.map((m, i) =>
                    m.role === 'user' ? (
                      <p key={i} className="max-w-[85%] self-end whitespace-pre-wrap rounded-[18px] rounded-br-[6px] px-4 py-2.5 text-[14.5px]" style={{ background: 'var(--brand-tint)' }}>
                        {m.text}
                      </p>
                    ) : (
                      <div key={i}>
                        <div className="text-[15px] leading-[1.7]" style={{ color: 'var(--text-body)' }}>
                          <Rich text={m.text} sources={m.cites} onCite={onCite} />
                        </div>
                        <Actions text={m.text} onSave={() => onSaveNote({ title: asked(i).slice(0, 90), text: m.text, cites: m.cites })} />
                      </div>
                    )
                  )}
                </div>
              )}
              {pending && (
                <div className={`flex flex-col gap-4 ${chat.length ? 'mt-6' : 'border-t pt-6'}`} style={{ borderColor: 'var(--border)' }}>
                  <p className="max-w-[85%] self-end rounded-[18px] rounded-br-[6px] px-4 py-2.5 text-[14.5px]" style={{ background: 'var(--brand-tint)' }}>
                    {pending}
                  </p>
                  <div className="flex gap-1.5" aria-label="Thinking">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className="h-2 w-2 animate-pulse rounded-full" style={{ background: 'var(--brand)', animationDelay: `${i * 150}ms` }} />
                    ))}
                  </div>
                </div>
              )}
              <div ref={end} />
            </>
          )}
        </div>
      </div>

      {hasSources && (
        <div className="shrink-0 px-4 pb-4">
          <div className="mx-auto w-full max-w-[720px]">
            {!pending && overview?.questions?.length > 0 && (
              <div className="mb-2 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
                {overview.questions.map((q) => (
                  <button key={q} type="button" onClick={() => send(q)} disabled={!sourceCount} className="shrink-0 rounded-full border px-3.5 py-1.5 text-[12.5px] transition-colors hover:bg-[var(--surface-sunken)] disabled:opacity-50" style={{ borderColor: 'var(--border-strong)', color: 'var(--text-body)' }}>
                    {q}
                  </button>
                ))}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                send()
              }}
              className="flex items-end gap-2 rounded-[22px] border py-2 pl-4 pr-2"
              style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }}
            >
              <textarea
                ref={box}
                value={input}
                onChange={(e) => setInput(e.target.value.slice(0, 2000))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    send()
                  }
                }}
                rows={1}
                disabled={!sourceCount}
                placeholder={sourceCount ? 'Ask about your sources…' : 'Tick a source to ask about it'}
                className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent py-2 text-[14.5px] outline-none"
              />
              <span className="mb-2.5 shrink-0 text-[11.5px] tabular-nums" style={{ color: 'var(--text-faint)' }}>
                {sourceCount} source{sourceCount === 1 ? '' : 's'}
              </span>
              <button type="submit" aria-label="Send" disabled={!sourceCount || !input.trim() || !!pending} className="grid h-9 w-9 shrink-0 place-items-center rounded-full transition-opacity disabled:opacity-30" style={{ background: 'var(--brand-solid)', color: '#fff' }}>
                <Send />
              </button>
            </form>
            {error && <p className="mt-2 text-[12.5px] text-[var(--status-weak)]">{error}</p>}
            <p className="mt-2 text-center text-[11px]" style={{ color: 'var(--text-faint)' }}>
              Syllabi answers only from your sources, and can still get things wrong. Check the cited source.
            </p>
          </div>
        </div>
      )}
    </section>
  )
}
