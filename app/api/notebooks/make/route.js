import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { MODELS, claim, settle } from '@/lib/ai-cost'
import { notebookRequest, enabledSources } from '@/lib/notebook-request'
import { KINDS, SCHEMAS, makeSystem, sourceBlock, cleanItem } from '@/lib/notebooks'

/**
 * Making something from a notebook's sources: a quiz, flashcards, a lesson,
 * a study guide or a mind map. The model answers in a fixed JSON shape
 * (lib/notebooks.js), which is checked and trimmed, then saved to the
 * notebook so it is there next time.
 *
 * { notebookId, kind, focus? } -> { item }
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function POST(request) {
  const ctx = await notebookRequest(request)
  if (ctx.error) return ctx.error
  const { supabase, user, profile, body, notebook } = ctx

  const kind = Object.hasOwn(KINDS, body.kind) ? body.kind : null
  if (!kind) return NextResponse.json({ error: 'Pick something to make.' }, { status: 400 })
  // An optional narrowing: "only chapter 3", "the Krebs cycle".
  const focus = typeof body.focus === 'string' ? body.focus.trim().slice(0, 200) : ''

  const sources = await enabledSources(supabase, notebook.id)
  if (!sources.length) return NextResponse.json({ error: 'Add a source first: notes, a PDF, photos or a link.' }, { status: 400 })

  const claimed = await claim(supabase, 'notebook_make', notebook.subject || '')
  if (!claimed.ok) return NextResponse.json({ error: claimed.error, code: claimed.code }, { status: claimed.status })

  const model = MODELS.tutor
  let response
  try {
    response = await new Anthropic().messages
      .stream(
        {
          model,
          max_tokens: KINDS[kind].maxTokens,
          // Low effort, as for cards from notes: thinking counts against
          // max_tokens, and the work is drawing out what the sources say.
          output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMAS[kind] } },
          system: [
            { type: 'text', text: makeSystem({ curriculum: profile.curriculum, subject: notebook.subject, kind }) },
            { type: 'text', text: `<sources>\n${sourceBlock(sources)}\n</sources>`, cache_control: { type: 'ephemeral' } },
          ],
          messages: [{ role: 'user', content: focus ? `Make it about this part only: ${focus}` : `Make it from all of the sources.` }],
        },
        { signal: request.signal }
      )
      .finalMessage()
  } catch (e) {
    console.error('notebook make:', e?.status || '', e?.message || e)
    await settle(supabase, claimed.id, model, request.signal.aborted ? undefined : null).catch(() => {})
    return NextResponse.json({ error: 'Syllabi could not make that just now. Try again in a minute.' }, { status: 502 })
  }
  await settle(supabase, claimed.id, model, response.usage).catch(() => {})

  let parsed = null
  try {
    parsed = JSON.parse(response.content.filter((b) => b.type === 'text').map((b) => b.text).join(''))
  } catch {
    parsed = null
  }
  const item = response.stop_reason === 'refusal' ? null : cleanItem(kind, parsed, sources.length)
  if (!item) return NextResponse.json({ error: 'Nothing usable came out of that. Try again, or add more detailed sources.' }, { status: 422 })

  // Which source each number meant, kept with the item like an answer's citations.
  const content = { ...item.content, sources: sources.map((s, i) => ({ n: i + 1, id: s.id, name: s.name })), focus: focus || null }
  const { data, error } = await supabase
    .from('notebook_items')
    .insert({ notebook_id: notebook.id, user_id: user.id, kind, title: item.title, content })
    .select('id, kind, title, content, created_at')
    .single()
  if (error) return NextResponse.json({ error: 'That was made but did not save. Try again.' }, { status: 500 })
  await supabase.from('notebooks').update({ updated_at: new Date().toISOString() }).eq('id', notebook.id)

  return NextResponse.json({ item: data, remaining: claimed.remaining })
}
