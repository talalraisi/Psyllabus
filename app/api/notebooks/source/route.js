import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { MODELS, claim, settle } from '@/lib/ai-cost'
import { pdfPages } from '@/lib/attachments'
import { fetchPage, LinkError } from '@/lib/link-fetch'
import { notebookRequest } from '@/lib/notebook-request'
import { READ_INSTRUCTIONS, MAX_SOURCE_CHARS } from '@/lib/notebooks'
import { youtubeId, videoInfo, videoNotes, VideoError, VIDEO_MODEL } from '@/lib/youtube'

/**
 * Adding a source to a notebook.
 *
 *   { kind: 'file', name, data }   a PDF or a photo, read into text once by
 *                                  Haiku (equations as LaTeX, diagrams in a
 *                                  line, handwriting typed out)
 *   { kind: 'paste', name, text }  pasted notes or a text file, kept as is
 *   { kind: 'link', url }          a web page's readable text, or for a
 *                                  YouTube link, notes Gemini takes from
 *                                  watching the video (lib/youtube.js), with
 *                                  or without captions
 *
 * Only reading a file costs anything, and it is claimed against the
 * 'notebook_read' allowance (109-notebooks.sql) before a token is spent. The
 * text is saved under the student's own row rules.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

const PDF_BYTES = 3 * 1024 * 1024
const PDF_PAGES = 40
const IMAGE_BYTES = 1.5 * 1024 * 1024

function sniffImage(buf) {
  if (buf.length >= 8 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'image/png'
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (buf.length >= 6 && buf.toString('ascii', 0, 4) === 'GIF8') return 'image/gif'
  return null
}

const cleanName = (s, fallback) => String(s || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 150) || fallback

export async function POST(request) {
  const ctx = await notebookRequest(request)
  if (ctx.error) return ctx.error
  const { supabase, user, body, notebook } = ctx

  const save = async (row) => {
    const { data, error } = await supabase
      .from('notebook_sources')
      .insert({ notebook_id: notebook.id, user_id: user.id, ...row, content: row.content.slice(0, MAX_SOURCE_CHARS) })
      .select('id, kind, name, url, enabled, created_at, content')
      .single()
    if (error) {
      const full = /up to 40 sources/.test(error.message)
      return NextResponse.json({ error: full ? 'A notebook holds up to 40 sources. Remove one first.' : 'That source did not save. Try again.' }, { status: full ? 409 : 500 })
    }
    await supabase.from('notebooks').update({ updated_at: new Date().toISOString() }).eq('id', notebook.id)
    const { content, ...rest } = data
    return NextResponse.json({ source: { ...rest, chars: content.length } })
  }

  if (body.kind === 'paste') {
    const text = typeof body.text === 'string' ? body.text.trim() : ''
    if (text.length < 20) return NextResponse.json({ error: 'Paste a few lines at least.' }, { status: 400 })
    if (text.length > MAX_SOURCE_CHARS) return NextResponse.json({ error: `That is over ${MAX_SOURCE_CHARS.toLocaleString()} characters. Split it into two sources.` }, { status: 413 })
    return save({ kind: 'paste', name: cleanName(body.name, text.split('\n')[0].slice(0, 60) || 'Pasted notes'), content: text })
  }

  if (body.kind === 'link' && youtubeId(body.url)) {
    const id = youtubeId(body.url)
    let info
    try {
      info = await videoInfo(id)
    } catch (e) {
      return NextResponse.json({ error: e.message }, { status: 422 })
    }
    const claimed = await claim(supabase, 'notebook_video', notebook.subject || '')
    if (!claimed.ok) return NextResponse.json({ error: claimed.code === 'daily_limit' ? 'That is all the videos for today. Five a day, back at midnight.' : claimed.error, code: claimed.code }, { status: claimed.status })
    try {
      const { text, usage } = await videoNotes(id, request.signal)
      await settle(supabase, claimed.id, VIDEO_MODEL, usage).catch(() => {})
      const name = info.channel ? `${info.title} · ${info.channel}` : info.title
      return save({ kind: 'video', name, url: `https://www.youtube.com/watch?v=${id}`, content: text })
    } catch (e) {
      // Settled at what it cost if the model ran, at nothing if it never started.
      await settle(supabase, claimed.id, VIDEO_MODEL, e?.usage?.input_tokens ? e.usage : null).catch(() => {})
      return NextResponse.json({ error: e instanceof VideoError ? e.message : 'The video could not be read just now.' }, { status: 422 })
    }
  }

  if (body.kind === 'link') {
    try {
      const page = await fetchPage(String(body.url || '').trim())
      return save({ kind: 'link', name: cleanName(page.title, new URL(page.url).hostname), url: page.url, content: page.text })
    } catch (e) {
      const why = e instanceof LinkError ? e.message : 'it did not load'
      return NextResponse.json({ error: `That page could not be added: ${why}.` }, { status: 422 })
    }
  }

  if (body.kind !== 'file' || typeof body.data !== 'string') return NextResponse.json({ error: 'Malformed request.' }, { status: 400 })
  const data = body.data.replace(/^data:[^,]+,/, '')
  const buf = Buffer.from(data, 'base64')
  const name = cleanName(body.name, 'File')

  let block
  let kind
  if (buf.toString('ascii', 0, 5) === '%PDF-') {
    if (buf.length > PDF_BYTES) return NextResponse.json({ error: `${name} is over 3 MB. Split it, or add the pages you need.` }, { status: 413 })
    if (pdfPages(buf) > PDF_PAGES) return NextResponse.json({ error: `${name} is over ${PDF_PAGES} pages. Split it into parts.` }, { status: 413 })
    block = { type: 'document', title: name, source: { type: 'base64', media_type: 'application/pdf', data } }
    kind = 'pdf'
  } else {
    const type = sniffImage(buf)
    if (!type) return NextResponse.json({ error: `${name} is not a PDF or a photo. Text files can be pasted in.` }, { status: 415 })
    if (buf.length > IMAGE_BYTES) return NextResponse.json({ error: `${name} is too big. Try a smaller photo.` }, { status: 413 })
    block = { type: 'image', source: { type: 'base64', media_type: type, data } }
    kind = 'image'
  }

  const claimed = await claim(supabase, 'notebook_read', notebook.subject || '')
  if (!claimed.ok) return NextResponse.json({ error: claimed.error, code: claimed.code }, { status: claimed.status })

  const model = MODELS.tutor
  let response
  try {
    response = await new Anthropic().messages
      .stream(
        {
          model,
          max_tokens: 16000,
          output_config: { effort: 'low' },
          system: READ_INSTRUCTIONS,
          messages: [{ role: 'user', content: [block, { type: 'text', text: 'Write out this material as text.' }] }],
        },
        { signal: request.signal }
      )
      .finalMessage()
  } catch (e) {
    console.error('notebook read:', e?.status || '', e?.message || e)
    await settle(supabase, claimed.id, model, request.signal.aborted ? undefined : null).catch(() => {})
    return NextResponse.json({ error: 'Syllabi could not read that just now. Try again in a minute.' }, { status: 502 })
  }
  await settle(supabase, claimed.id, model, response.usage).catch(() => {})

  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim()
  if (response.stop_reason === 'refusal' || text.length < 20) {
    return NextResponse.json({ error: `No readable text came out of ${name}. Try a clearer photo or a different file.` }, { status: 422 })
  }
  return save({ kind, name, content: text })
}
