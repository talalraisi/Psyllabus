'use client'

import { useEffect, useRef, useState } from 'react'
import { prepare } from '@/components/syllabi/files'
import { Upload, Back, SourceIcon, tint } from '@/components/notebooks/ui'
import { Close } from '@/components/syllabi/icons'
import { MAX_SOURCES } from '@/lib/notebooks'

/**
 * Adding sources: drop files anywhere on the box or choose them, or add a
 * web page or pasted text. Files are read one after another (each is read
 * into text by Syllabi as it arrives); when everything has gone in, the
 * dialog closes itself and the notebook writes its overview.
 */

const ACCEPT = 'application/pdf,image/png,image/jpeg,image/webp,image/gif,.txt,.md,.csv,text/plain'

export default function AddSources({ post, count, onAdded, onClose }) {
  const [mode, setMode] = useState('main')
  const [queue, setQueue] = useState([]) // { key, name, state: 'reading' | 'done' | message }
  const [drag, setDrag] = useState(false)
  const [text, setText] = useState('')
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const added = useRef(0)
  const [addedCount, setAddedCount] = useState(0)
  const fileRef = useRef(null)
  const busy = queue.some((q) => q.state === 'reading')
  const total = count + addedCount

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !busy && onClose(added.current > 0)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const track = (name) => {
    const key = `${name}-${Date.now()}-${Math.random()}`
    setQueue((q) => [...q, { key, name, state: 'reading' }])
    return (state) => setQueue((q) => q.map((x) => (x.key === key ? { ...x, state } : x)))
  }

  /** Everything in, nothing failed: close. A failure stays up so it can be read. */
  const finish = (failed) => {
    if (!failed && added.current > 0) onClose(true)
  }

  const upload = async (files) => {
    setError('')
    let failed = false
    for (const file of files.slice(0, Math.max(0, MAX_SOURCES - total))) {
      const mark = track(file.name)
      try {
        const json = /^text\//.test(file.type) || /\.(txt|md|csv)$/i.test(file.name)
          ? await post('source', { kind: 'paste', name: file.name, text: await file.text() })
          : await post('source', { kind: 'file', name: file.name, data: (await prepare(file)).data })
        onAdded(json.source)
        added.current += 1
        setAddedCount((n) => n + 1)
        mark('done')
      } catch (e) {
        failed = true
        mark(e.message || `${file.name} could not be added.`)
      }
    }
    finish(failed)
  }

  const addLink = async () => {
    setError('')
    const mark = track(url.trim())
    try {
      const json = await post('source', { kind: 'link', url: url.trim() })
      onAdded(json.source)
      added.current += 1
        setAddedCount((n) => n + 1)
      mark('done')
      setUrl('')
      finish(false)
    } catch (e) {
      mark(e.message)
    }
  }

  const addText = async () => {
    setError('')
    try {
      const json = await post('source', { kind: 'paste', name: '', text })
      onAdded(json.source)
      added.current += 1
        setAddedCount((n) => n + 1)
      setText('')
      finish(false)
    } catch (e) {
      setError(e.message)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Add sources">
      <div className="absolute inset-0 bg-black/40" onClick={() => !busy && onClose(added.current > 0)} />
      <div className="relative flex max-h-[90dvh] w-full max-w-[680px] flex-col overflow-y-auto rounded-[22px] border p-6 shadow-2xl sm:p-7" style={{ borderColor: 'var(--border-strong)', background: 'var(--surface)' }}>
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2">
            {mode !== 'main' && (
              <button type="button" onClick={() => setMode('main')} aria-label="Back" className="grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--surface-sunken)]">
                <Back />
              </button>
            )}
            <h2 className="text-[20px] font-semibold tracking-[-0.02em]">{mode === 'link' ? 'Add a web page' : mode === 'text' ? 'Paste text' : 'Add sources'}</h2>
          </div>
          <button type="button" onClick={() => onClose(added.current > 0)} disabled={busy} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--surface-sunken)] disabled:opacity-40">
            <Close size={14} />
          </button>
        </div>

        {mode === 'main' && (
          <>
            <p className="mt-2 text-[13.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Sources are what Syllabi works from: your class notes, a textbook chapter, slides, a revision website. Every answer and every quiz comes from them.
            </p>
            <div
              onDragOver={(e) => {
                e.preventDefault()
                setDrag(true)
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDrag(false)
                upload([...e.dataTransfer.files])
              }}
              className="mt-5 flex flex-col items-center justify-center rounded-[16px] border-2 border-dashed px-6 py-10 text-center transition-colors"
              style={{ borderColor: drag ? 'var(--brand)' : 'var(--border-strong)', background: drag ? 'var(--brand-tint)' : 'transparent' }}
            >
              <span className="grid h-12 w-12 place-items-center rounded-full" style={{ background: 'var(--brand-tint)', color: 'var(--brand)' }}>
                <Upload />
              </span>
              <p className="mt-3 text-[15px] font-semibold">Upload sources</p>
              <p className="mt-1 text-[13px]" style={{ color: 'var(--text-muted)' }}>
                Drag and drop, or{' '}
                <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="font-semibold text-[var(--brand)] hover:underline">
                  choose files
                </button>
              </p>
              <p className="mt-3 text-[11.5px]" style={{ color: 'var(--text-faint)' }}>
                PDF (up to 40 pages), photos of notes, text files
              </p>
              <input
                ref={fileRef}
                type="file"
                multiple
                accept={ACCEPT}
                className="hidden"
                onChange={(e) => {
                  const files = [...(e.target.files || [])]
                  e.target.value = ''
                  upload(files)
                }}
              />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              {[
                ['link', 'Web page', 'link', 'A revision site or article'],
                ['text', 'Paste text', 'paste', 'Notes copied from anywhere'],
              ].map(([k, label, icon, line]) => (
                <button key={k} type="button" onClick={() => setMode(k)} className="flex items-center gap-3 rounded-[14px] border px-4 py-3.5 text-left transition-colors hover:bg-[var(--surface-sunken)]" style={{ borderColor: 'var(--border-strong)' }}>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{ background: tint('#2f6fc4', 14), color: '#2f6fc4' }}>
                    <SourceIcon kind={icon} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14px] font-medium">{label}</span>
                    <span className="block truncate text-[12px]" style={{ color: 'var(--text-faint)' }}>
                      {line}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </>
        )}

        {mode === 'link' && (
          <div className="mt-5 flex flex-col gap-3">
            <p className="text-[13.5px]" style={{ color: 'var(--text-muted)' }}>
              Paste the address of a page. Its text is saved as a source.
            </p>
            <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && /^https:\/\/\S+\.\S+/.test(url.trim()) && addLink()} placeholder="https://" inputMode="url" className="control-lg rounded-[12px] border px-4 text-[14px]" style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }} />
            <button type="button" disabled={!/^https:\/\/\S+\.\S+/.test(url.trim()) || busy} onClick={addLink} className="btn btn-solid control-md self-end disabled:opacity-40">
              {busy ? 'Adding…' : 'Add'}
            </button>
          </div>
        )}

        {mode === 'text' && (
          <div className="mt-5 flex flex-col gap-3">
            <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} rows={10} placeholder="Paste your notes here" className="rounded-[12px] border px-4 py-3 text-[14px]" style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }} />
            <button type="button" disabled={text.trim().length < 20} onClick={addText} className="btn btn-solid control-md self-end disabled:opacity-40">
              Add
            </button>
          </div>
        )}

        {(queue.length > 0 || error) && (
          <ul className="mt-4 flex flex-col gap-1.5">
            {queue.map((q) => (
              <li key={q.key} className="flex items-center gap-2 text-[12.5px]" style={{ color: q.state === 'reading' ? 'var(--text-muted)' : q.state === 'done' ? 'var(--brand)' : 'var(--status-weak)' }}>
                <span className="min-w-0 truncate">
                  {q.state === 'reading' ? `Reading ${q.name}…` : q.state === 'done' ? `Added ${q.name}` : q.state}
                </span>
              </li>
            ))}
            {error && <li className="text-[12.5px] text-[var(--status-weak)]">{error}</li>}
          </ul>
        )}

        <div className="mt-6 flex items-center gap-3">
          <span className="text-[11.5px] tabular-nums" style={{ color: 'var(--text-faint)' }}>
            Sources {total} / {MAX_SOURCES}
          </span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: 'var(--border-strong)' }}>
            <span className="block h-full rounded-full" style={{ width: `${Math.min(100, (total / MAX_SOURCES) * 100)}%`, background: 'var(--brand)' }} />
          </span>
        </div>
      </div>
    </div>
  )
}
