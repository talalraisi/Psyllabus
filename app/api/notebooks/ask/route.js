import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { MODELS, claim, settle } from '@/lib/ai-cost'
import { notebookRequest, enabledSources } from '@/lib/notebook-request'
import { askSystem, sourceBlock } from '@/lib/notebooks'

/**
 * Asking a notebook something. The answer comes from the notebook's sources
 * alone and cites them by number; the numbers are saved with the answer
 * (which source each pointed at), so switching a source off later does not
 * make an old answer point at the wrong one.
 *
 * The sources go in the system prompt with a cache mark, so a conversation
 * pays for them in full once and at a tenth after that.
 *
 * { notebookId, message } -> { answer, cites, chat }
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const MAX_MESSAGE = 2000
const KEEP = 60 // messages saved per notebook
const HISTORY = 8 // messages sent back with a question

export async function POST(request) {
  const ctx = await notebookRequest(request)
  if (ctx.error) return ctx.error
  const { supabase, profile, body, notebook } = ctx

  const message = typeof body.message === 'string' ? body.message.trim() : ''
  if (!message) return NextResponse.json({ error: 'Ask something first.' }, { status: 400 })
  if (message.length > MAX_MESSAGE) return NextResponse.json({ error: `Keep it under ${MAX_MESSAGE} characters.` }, { status: 413 })

  const sources = await enabledSources(supabase, notebook.id)
  if (!sources.length) return NextResponse.json({ error: 'Add a source first: notes, a PDF, photos or a link.' }, { status: 400 })

  const claimed = await claim(supabase, 'notebook_ask', notebook.subject || '')
  if (!claimed.ok) return NextResponse.json({ error: claimed.error, code: claimed.code }, { status: claimed.status })

  const history = (Array.isArray(notebook.chat) ? notebook.chat : [])
    .slice(-HISTORY)
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text)
  // The model needs turns to alternate and to start with the student.
  while (history.length && history[0].role !== 'user') history.shift()

  const model = MODELS.tutor
  let response
  try {
    response = await new Anthropic().messages
      .stream(
        {
          model,
          max_tokens: 4000,
          output_config: { effort: 'low' },
          system: [
            { type: 'text', text: askSystem({ curriculum: profile.curriculum, subject: notebook.subject }) },
            { type: 'text', text: `<sources>\n${sourceBlock(sources)}\n</sources>`, cache_control: { type: 'ephemeral' } },
          ],
          messages: [...history.map((m) => ({ role: m.role, content: m.text })), { role: 'user', content: message }],
        },
        { signal: request.signal }
      )
      .finalMessage()
  } catch (e) {
    console.error('notebook ask:', e?.status || '', e?.message || e)
    await settle(supabase, claimed.id, model, request.signal.aborted ? undefined : null).catch(() => {})
    return NextResponse.json({ error: 'Syllabi could not answer just now. Try again in a minute.' }, { status: 502 })
  }
  await settle(supabase, claimed.id, model, response.usage).catch(() => {})

  const answer =
    response.stop_reason === 'refusal'
      ? 'Syllabi can’t help with that one.'
      : response.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim()
  if (!answer) return NextResponse.json({ error: 'No answer came back. Try asking another way.' }, { status: 502 })

  // Which source each number in this answer meant, at the moment it was written.
  const used = [...new Set([...answer.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])))]
  const cites = used.filter((n) => n >= 1 && n <= sources.length).map((n) => ({ n, id: sources[n - 1].id, name: sources[n - 1].name }))

  const at = new Date().toISOString()
  const chat = [
    ...(Array.isArray(notebook.chat) ? notebook.chat : []),
    { role: 'user', text: message, at },
    { role: 'assistant', text: answer, cites, at },
  ].slice(-KEEP)
  await supabase.from('notebooks').update({ chat, updated_at: at }).eq('id', notebook.id)

  return NextResponse.json({ answer, cites, chat, remaining: claimed.remaining })
}
