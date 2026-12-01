'use client'

import { useEffect, useRef, useState } from 'react'
import { Rich } from '@/components/notebooks/ItemViews'
import { Copy, Check } from '@/components/syllabi/icons'
import { PanelHead } from '@/components/notebooks/SourcesPanel'
import { IconArrowRight } from '@/components/Icons'

/**
 * Asking the notebook. It opens on a briefing of what the sources cover,
 * with the questions worth starting on, and the conversation runs below it.
 * Any answer can be kept as a note in Study tools.
 */

function Actions({ text, onKeep }) {
  const [copied, setCopied] = useState(false)
  const [kept, setKept] = useState(false)
  return (
    <div className="mt-1.5 flex items-center gap-4 text-[12px] font-medium">
      <button
        type="button"
        onClick={async () => {
          if (kept) return
          setKept(true)
          await onKeep()
        }}
        className="flex items-center gap-1 hover:underline"
        style={{ color: kept ? 'var(--brand)' : 'var(--text-faint)' }}
      >
        {kept && <Check size={12} />}
        {kept ? 'Kept in notes' : 'Keep as a note'}
      </button>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard?.writeText(text.replace(/\[\d{1,2}\]/g, '')).then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          })
        }}
        className="flex items-center gap-1 hover:underline"
        style={{ color: 'var(--text-faint)' }}
      >
        {copied ? <Check size={12} /> : <Copy size={12} />}
        {copied ? 'Copied' : 'Copy'}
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
  const chat = Array.isArray(notebook?.chat) ? notebook.chat : []
  const overview = notebook?.overview

  useEffect(() => {
    if (chat.length || pending) end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [chat.length, pending])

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
    if (!window.confirm('Clear this conversation? Kept notes stay.')) return
    setNotebook((n) => ({ ...n, chat: [] }))
    await onClear()
  }

  const asked = (i) => (chat[i - 1]?.role === 'user' ? chat[i - 1].text : 'Note')

  return (
    <section className="flex min-h-0 w-full min-w-0 flex-col" aria-label="Ask">
      <PanelHead title="Ask">
        {chat.length > 0 && (
          <button type="button" onClick={clear} className="rounded-[8px] px-2 py-1 text-[12px] font-medium hover:bg-[var(--surface-sunken)]" style={{ color: 'var(--text-faint)' }}>
            Clear
          </button>
        )}
      </PanelHead>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[680px] px-5 pb-6 pt-2 sm:px-7">
          {!hasSources ? (
            <div className="py-12">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--text-faint)' }}>
                How it works
              </p>
              <h2 className="mt-3 text-[clamp(1.35rem,2.6vw,1.75rem)] font-semibold leading-tight tracking-[-0.025em]">Your notes, turned into revision</h2>
              <ol className="mt-5 flex flex-col gap-3">
                {[
                  ['Add what you study from', 'notes, a PDF chapter, photos of your book, a website or a YouTube lesson'],
                  ['Ask anything about it', 'answers come only from your sources, and show which one'],
                  ['Make something to revise with', 'a quiz, flashcards, a lesson, a study guide or a mind map'],
                  ['Save it as a notebook', 'and come back to it from the list'],
                ].map(([a, b], i) => (
                  <li key={a} className="flex gap-3">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-semibold tabular-nums" style={{ background: 'var(--brand-tint)', color: 'var(--brand)' }}>
                      {i + 1}
                    </span>
                    <span className="text-[14px]" style={{ color: 'var(--text-body)' }}>
                      <strong className="font-semibold" style={{ color: 'var(--text)' }}>
                        {a}
                      </strong>
                      : {b}
                    </span>
                  </li>
                ))}
              </ol>
              <button type="button" onClick={onAdd} className="btn btn-solid control-md mt-7">
                Add your first source
                <IconArrowRight width={15} height={15} />
              </button>
            </div>
          ) : (
            <>
              <div className="rounded-[16px] border p-5" style={{ borderColor: 'var(--border)', background: 'var(--surface-sunken)' }}>
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--text-faint)' }}>
                  What your sources cover
                </p>
                {writing && !overview ? (
                  <div className="mt-4 flex flex-col gap-2" aria-label="Reading your sources">
                    {[100, 92, 96, 55].map((w, i) => (
                      <span key={i} className="h-3 animate-pulse rounded-full" style={{ width: `${w}%`, background: 'var(--border-strong)' }} />
                    ))}
                  </div>
                ) : overview ? (
                  <>
                    <div className="mt-3 text-[14.5px] leading-[1.7]" style={{ color: 'var(--text-body)', opacity: writing ? 0.5 : 1 }}>
                      <Rich text={overview.summary} sources={overview.sources} onCite={onCite} />
                    </div>
                    <Actions text={overview.summary} onKeep={() => onSaveNote({ title: `Briefing: ${notebook.title}`, text: overview.summary, cites: overview.sources })} />
                    {overview.questions?.length > 0 && (
                      <>
                        <p className="mt-5 text-[10.5px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--text-faint)' }}>
                          Start with
                        </p>
                        <ul className="mt-2 flex flex-col">
                          {overview.questions.map((q) => (
                            <li key={q}>
                              <button
                                type="button"
                                disabled={!sourceCount || !!pending}
                                onClick={() => send(q)}
                                className="group flex w-full items-center gap-2 border-t py-2.5 text-left text-[13.5px] font-medium disabled:opacity-50"
                                style={{ borderColor: 'var(--border)' }}
                              >
                                <span className="flex-1">{q}</span>
                                <IconArrowRight width={14} height={14} className="shrink-0 text-[var(--brand)] transition-transform group-hover:translate-x-0.5" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </>
                ) : (
                  <p className="mt-3 text-[13.5px]" style={{ color: 'var(--text-muted)' }}>
                    Ask anything below.
                  </p>
                )}
              </div>

              {chat.length > 0 && (
                <div className="mt-7 flex flex-col gap-6">
                  {chat.map((m, i) =>
                    m.role === 'user' ? (
                      <p key={i} className="border-l-2 pl-3 text-[14.5px] font-semibold" style={{ borderColor: 'var(--brand)' }}>
                        {m.text}
                      </p>
                    ) : (
                      <div key={i} className="-mt-3">
                        <div className="text-[14.5px] leading-[1.7]" style={{ color: 'var(--text-body)' }}>
                          <Rich text={m.text} sources={m.cites} onCite={onCite} />
                        </div>
                        <Actions text={m.text} onKeep={() => onSaveNote({ title: asked(i).slice(0, 90), text: m.text, cites: m.cites })} />
                      </div>
                    )
                  )}
                </div>
              )}
              {pending && (
                <div className="mt-7 flex flex-col gap-3">
                  <p className="border-l-2 pl-3 text-[14.5px] font-semibold" style={{ borderColor: 'var(--brand)' }}>
                    {pending}
                  </p>
                  <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
                    Reading your sources…
                  </p>
                </div>
              )}
              <div ref={end} />
            </>
          )}
        </div>
      </div>

      {hasSources && (
        <div className="shrink-0 border-t px-4 py-3" style={{ borderColor: 'var(--border)' }}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              send()
            }}
            className="mx-auto flex w-full max-w-[680px] items-end gap-2"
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
              placeholder={sourceCount ? 'Ask about your sources' : 'Turn on a source to ask about it'}
              className="max-h-40 min-h-[42px] flex-1 resize-none rounded-[12px] border px-3.5 py-2.5 text-[14.5px]"
              style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }}
            />
            <button type="submit" disabled={!sourceCount || !input.trim() || !!pending} className="btn btn-solid control-md shrink-0 disabled:opacity-40">
              Ask
            </button>
          </form>
          {error && <p className="mx-auto mt-2 max-w-[680px] text-[12.5px] text-[var(--status-weak)]">{error}</p>}
          <p className="mx-auto mt-1.5 max-w-[680px] text-[11px]" style={{ color: 'var(--text-faint)' }}>
            From your {sourceCount} source{sourceCount === 1 ? '' : 's'} in use only. Tap a number to check where a point came from.
          </p>
        </div>
      )}
    </section>
  )
}
