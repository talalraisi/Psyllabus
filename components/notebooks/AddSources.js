'use client'

import { useEffect, useRef, useState } from 'react'
import { prepare } from '@/components/syllabi/files'
import { Upload, SourceIcon } from '@/components/notebooks/ui'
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
  const [mode, setMode] = useState('upload')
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
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Add sources">
      <div className="absolute inset-0 bg-black/50" onClick={() => !busy && onClose(added.current > 0)} />
      <div className="relative flex max-h-[92dvh] w-full max-w-[560px] flex-col overflow-y-auto rounded-t-[20px] border p-5 shadow-2xl sm:rounded-[20px] sm:p-6" style={{ borderColor: 'var(--border-strong)', background: 'var(--surface)' }}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--text-faint)' }}>
              Sources {total} of {MAX_SOURCES}
            </p>
            <h2 className="mt-1 text-[19px] font-semibold tracking-[-0.02em]">Add to this notebook</h2>
          </div>
          <button type="button" onClick={() => onClose(added.current > 0)} disabled={busy} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--surface-sunken)] disabled:opacity-40">
            <Close size={14} />
          </button>
        </div>

        <div className="mt-4 flex gap-1 rounded-[12px] p-1" style={{ background: 'var(--surface-sunken)' }}>
          {[
            ['upload', 'Files', 'pdf'],
            ['link', 'Link or video', 'video'],
            ['text', 'Paste', 'paste'],
          ].map(([k, label, icon]) => (
            <button
              key={k}
              type="button"
              onClick={() => setMode(k)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-[9px] py-2 text-[13px] font-medium transition-colors"
              style={mode === k ? { background: 'var(--surface)', color: 'var(--text)' } : { color: 'var(--text-muted)' }}
            >
              <SourceIcon kind={icon} size={14} />
              {label}
            </button>
          ))}
        </div>

        {mode === 'upload' && (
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
            onClick={() => !busy && fileRef.current?.click()}
            className="mt-4 flex cursor-pointer items-center gap-4 rounded-[14px] border-2 border-dashed px-5 py-6 transition-colors"
            style={{ borderColor: drag ? 'var(--brand)' : 'var(--border-strong)', background: drag ? 'var(--brand-tint)' : 'transparent' }}
          >
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px]" style={{ background: 'var(--brand-tint)', color: 'var(--brand)' }}>
              <Upload size={20} />
            </span>
            <span className="min-w-0">
              <span className="block text-[14px] font-semibold">{busy ? 'Reading…' : 'Drop files here, or tap to choose'}</span>
              <span className="mt-0.5 block text-[12px]" style={{ color: 'var(--text-faint)' }}>
                PDFs up to 40 pages, photos of notes, text files. Several at once is fine.
              </span>
            </span>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept={ACCEPT}
              className="hidden"
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                const files = [...(e.target.files || [])]
                e.target.value = ''
                upload(files)
              }}
            />
          </div>
        )}

        {mode === 'link' && (
          <div className="mt-4 flex flex-col gap-3">
            <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && /^https:\/\/\S+\.\S+/.test(url.trim()) && addLink()} placeholder="https://" inputMode="url" className="control-lg rounded-[12px] border px-4 text-[14px]" style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }} />
            <p className="text-[12px] leading-relaxed" style={{ color: 'var(--text-faint)' }}>
              A web page, or a YouTube video. Syllabi watches the video for you, so it works without captions too; it reads up to the first 40 minutes and takes about a minute. Pages behind a login can&apos;t be read.
            </p>
            <button type="button" disabled={!/^https:\/\/\S+\.\S+/.test(url.trim()) || busy} onClick={addLink} className="btn btn-solid control-md self-end disabled:opacity-40">
              {busy ? 'Adding…' : 'Add page'}
            </button>
          </div>
        )}

        {mode === 'text' && (
          <div className="mt-4 flex flex-col gap-3">
            <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} rows={9} placeholder="Paste your notes here" className="rounded-[12px] border px-4 py-3 text-[14px]" style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }} />
            <button type="button" disabled={text.trim().length < 20} onClick={addText} className="btn btn-solid control-md self-end disabled:opacity-40">
              Add notes
            </button>
          </div>
        )}

        {(queue.length > 0 || error) && (
          <ul className="mt-4 flex flex-col gap-1.5">
            {queue.map((q) => (
              <li key={q.key} className="flex items-center gap-2 text-[12.5px]" style={{ color: q.state === 'reading' ? 'var(--text-muted)' : q.state === 'done' ? 'var(--brand)' : 'var(--status-weak)' }}>
                <span className="min-w-0 truncate">
                  {q.state === 'reading' ? (/youtu\.?be/.test(q.name) ? 'Watching the video… this takes about a minute' : `Reading ${q.name}…`) : q.state === 'done' ? `Added ${q.name}` : q.state}
                </span>
              </li>
            ))}
            {error && <li className="text-[12.5px] text-[var(--status-weak)]">{error}</li>}
          </ul>
        )}

      </div>
    </div>
  )
}
