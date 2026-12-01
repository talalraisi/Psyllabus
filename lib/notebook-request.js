import { NextResponse } from 'next/server'
import { supabaseFor, fromOurOwnSite } from '@/lib/request-supabase'
import { hasSyllabi } from '@/lib/access'

/**
 * The checks every notebook route makes before a token is spent: our own
 * site, the key set, signed in, Syllabi on the plan, a readable body, and a
 * notebook that is this student's (the row rules decide that: someone else's
 * notebook simply is not found).
 *
 * Returns { error } as a response to send, or what the route needs.
 */
export async function notebookRequest(request) {
  const fail = (status, error, code) => ({ error: NextResponse.json({ error, ...(code ? { code } : {}) }, { status }) })
  if (!fromOurOwnSite(request)) return fail(403, 'Not allowed from there.')
  if (!process.env.ANTHROPIC_API_KEY) return fail(503, 'Syllabi is not switched on yet.', 'not_configured')

  const supabase = supabaseFor(request)
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return fail(401, 'Sign in first.')

  const { data: profile } = await supabase
    .from('profiles')
    .select('plan, is_admin, access_expires_at, subjects, curriculum')
    .eq('id', user.id)
    .maybeSingle()
  if (!hasSyllabi(profile)) return fail(402, 'Notebooks come with Premium.', 'upgrade_required')

  const body = await request.json().catch(() => null)
  if (!body || typeof body.notebookId !== 'string') return fail(400, 'Malformed request.')

  const { data: notebook } = await supabase.from('notebooks').select('id, title, subject, chat').eq('id', body.notebookId).maybeSingle()
  if (!notebook) return fail(404, 'That notebook is not here any more.')

  return { supabase, user, profile, body, notebook }
}

/** The notebook's sources that are switched on, oldest first: the numbering citations use. */
export async function enabledSources(supabase, notebookId) {
  const { data } = await supabase
    .from('notebook_sources')
    .select('id, name, content')
    .eq('notebook_id', notebookId)
    .eq('enabled', true)
    .order('created_at')
  return data || []
}
