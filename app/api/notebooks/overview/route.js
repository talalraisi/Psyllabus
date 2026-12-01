import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { MODELS, claim, settle } from '@/lib/ai-cost'
import { notebookRequest, enabledSources } from '@/lib/notebook-request'
import { overviewSystem, OVERVIEW_SCHEMA, sourceBlock } from '@/lib/notebooks'

/**
 * The notebook's overview: a short summary of its sources with citations,
 * three questions to start with, an emoji, and a title when the notebook
 * still has the default one. Written when sources are added, and saved, so
 * opening the notebook costs nothing.
 *
 * { notebookId } -> { notebook: { title, emoji, overview } }
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const DEFAULT_TITLE = 'Untitled notebook'
// The emoji must be a short run of pictographs, not text the model slipped in.
const EMOJI = /^[\p{Extended_Pictographic}\p{Emoji_Component}‍️]{1,8}$/u

export async function POST(request) {
  const ctx = await notebookRequest(request)
  if (ctx.error) return ctx.error
  const { supabase, profile, notebook } = ctx

  const sources = await enabledSources(supabase, notebook.id)
  if (!sources.length) {
    await supabase.from('notebooks').update({ overview: null }).eq('id', notebook.id)
    return NextResponse.json({ notebook: { title: notebook.title, emoji: null, overview: null } })
  }

  const claimed = await claim(supabase, 'notebook_overview', notebook.subject || '')
  if (!claimed.ok) return NextResponse.json({ error: claimed.error, code: claimed.code }, { status: claimed.status })

  const model = MODELS.tutor
  let response
  try {
    response = await new Anthropic().messages
      .stream(
        {
          model,
          // Low effort: Haiku thinks by default, and thinking counts against
          // max_tokens; a summary needs little of it.
          max_tokens: 3000,
          output_config: { effort: 'low', format: { type: 'json_schema', schema: OVERVIEW_SCHEMA } },
          system: [
            { type: 'text', text: overviewSystem({ curriculum: profile.curriculum, subject: notebook.subject }) },
            { type: 'text', text: `<sources>\n${sourceBlock(sources)}\n</sources>`, cache_control: { type: 'ephemeral' } },
          ],
          messages: [{ role: 'user', content: 'Write the overview.' }],
        },
        { signal: request.signal }
      )
      .finalMessage()
  } catch (e) {
    console.error('notebook overview:', e?.status || '', e?.message || e)
    await settle(supabase, claimed.id, model, request.signal.aborted ? undefined : null).catch(() => {})
    return NextResponse.json({ error: 'The overview could not be written just now.' }, { status: 502 })
  }
  await settle(supabase, claimed.id, model, response.usage).catch(() => {})

  let raw = null
  try {
    raw = JSON.parse(response.content.filter((b) => b.type === 'text').map((b) => b.text).join(''))
  } catch {
    raw = null
  }
  const summary = String(raw?.summary || '').trim().slice(0, 1500)
  if (!summary) return NextResponse.json({ error: 'The overview could not be written just now.' }, { status: 502 })

  const overview = {
    summary,
    questions: (raw.questions || []).map((q) => String(q).trim().slice(0, 140)).filter(Boolean).slice(0, 3),
    sources: sources.map((s, i) => ({ n: i + 1, id: s.id, name: s.name })),
  }
  const emoji = EMOJI.test(String(raw.emoji || '').trim()) ? String(raw.emoji).trim() : null
  const title = notebook.title === DEFAULT_TITLE ? String(raw.title || '').trim().slice(0, 80) || DEFAULT_TITLE : notebook.title

  await supabase.from('notebooks').update({ overview, emoji, title }).eq('id', notebook.id)
  return NextResponse.json({ notebook: { title, emoji, overview } })
}
