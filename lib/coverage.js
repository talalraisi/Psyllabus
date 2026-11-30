import { fetchAll } from '@/lib/fetch-all'

/**
 * How much of each subject actually has questions in it.
 *
 * Every subject in the picker looks identical, and 166 of the 173 have nothing
 * in them. A student choosing their six will pick four empty ones and conclude
 * the product is broken — which, for those four, it is. Saying so before they
 * choose costs one round trip and is the difference between a beta that
 * produces feedback and one that produces shrugs.
 *
 * Cached for the session, because it changes when questions are generated, not
 * while somebody is filling in a form.
 */

let cache = null
let inFlight = null

export async function getCoverage(supabase) {
  if (cache) return cache
  if (inFlight) return inFlight

  inFlight = supabase
    .rpc('subject_coverage')
    .then(({ data, error }) => {
      inFlight = null
      if (error) return {}
      const map = {}
      for (const row of data || []) {
        map[row.subject] = {
          subtopics: row.subtopics,
          covered: row.covered,
          questions: row.questions,
        }
      }
      cache = map
      return map
    })
    .catch(() => {
      inFlight = null
      return {}
    })

  return inFlight
}

/**
 * What to say about a subject on a picker.
 *
 * Deliberately not a percentage. "3% covered" reads as a defect; "ready to
 * quiz" and "no questions yet" are the two facts a student is actually deciding
 * between, and the middle case is worth naming because a subject with a third
 * of its subtopics covered is genuinely usable.
 */
export function coverageLabel(entry) {
  if (!entry || !entry.questions) return { label: 'No questions yet', tone: 'faint' }
  const share = entry.subtopics ? entry.covered / entry.subtopics : 0
  if (share >= 0.6) return { label: `${entry.questions} questions`, tone: 'good' }
  if (share >= 0.15) return { label: `${entry.questions} questions, partial`, tone: 'part' }
  return { label: `${entry.questions} questions so far`, tone: 'faint' }
}

/**
 * The set of subtopics that actually have questions, as "subject::subtopic".
 *
 * The planner uses it to rank things a student can sit above things they
 * cannot. Cached like the subject counts, and for the same reason: it changes
 * when questions are generated, not while somebody is using the app.
 */
let subtopicCache = null
let subtopicInFlight = null

// Kept on the device for a few hours as well: it changes when a content
// build publishes, not between one page and the next, and fetching it was
// most of the dashboard's wait.
// v2: v1 could hold a list cut off at 1,000 subtopics (see fetchAll).
const STORE = 'psy:covered:v2'
const STORE_MS = 6 * 3600 * 1000
function stored() {
  try {
    const e = JSON.parse(localStorage.getItem(STORE) || 'null')
    return e && Date.now() - e.at < STORE_MS && Array.isArray(e.keys) ? new Set(e.keys) : null
  } catch {
    return null
  }
}

export async function getCoveredSubtopics(supabase) {
  if (subtopicCache) return subtopicCache
  if (typeof window !== 'undefined') {
    const kept = stored()
    if (kept) return (subtopicCache = kept)
  }
  if (subtopicInFlight) return subtopicInFlight

  subtopicInFlight = fetchAll(() => supabase.rpc('subtopic_coverage'), { order: ['subject', 'subtopic'] })
    .then(({ data, error }) => {
      subtopicInFlight = null
      // An empty set would demote everything equally, which is the same as
      // no opinion — so a failure here costs the ordering, not the page.
      if (error) return null
      const set = new Set((data || []).map((r) => `${r.subject}::${r.subtopic}`))
      subtopicCache = set
      try {
        localStorage.setItem(STORE, JSON.stringify({ at: Date.now(), keys: [...set] }))
      } catch {
        // Not kept; fetched again next time.
      }
      return set
    })
    .catch(() => {
      subtopicInFlight = null
      return null
    })

  return subtopicInFlight
}

/**
 * Questions behind each subtopic, as "subject::subtopic" → count.
 *
 * The same RPC as getCoveredSubtopics, kept with its numbers, so a page can
 * say "4 questions" instead of only yes or no. Subtopics with none are simply
 * missing from the map. Cached for the session.
 *
 * Pass a subject when a page shows only one: a hundred-odd rows in one
 * request, instead of every subject's six thousand.
 */
const countsCache = new Map()
const countsInFlight = new Map()

export async function getSubtopicCounts(supabase, subject = null) {
  const key = subject || '*'
  if (countsCache.has(key)) return countsCache.get(key)
  if (countsInFlight.has(key)) return countsInFlight.get(key)
  const request = fetchAll(
    () => (subject ? supabase.rpc('subtopic_coverage').eq('subject', subject) : supabase.rpc('subtopic_coverage')),
    { order: ['subject', 'subtopic'] }
  )
    .then(({ data, error }) => {
      countsInFlight.delete(key)
      if (error) return null
      const map = new Map((data || []).map((r) => [`${r.subject}::${r.subtopic}`, r.questions]))
      countsCache.set(key, map)
      return map
    })
    .catch(() => {
      countsInFlight.delete(key)
      return null
    })
  countsInFlight.set(key, request)
  return request
}

/** Fewer questions than this and a subtopic is thin: a quiz repeats itself soon. */
export const THIN_SUBTOPIC = 10

/** What to say about one subtopic's bank. */
export function subtopicCountLabel(count) {
  if (!count) return { label: 'No questions yet', tone: 'faint', empty: true }
  const n = `${count} question${count === 1 ? '' : 's'}`
  if (count < THIN_SUBTOPIC) return { label: `Thin · ${n}`, tone: 'part', thin: true }
  return { label: n, tone: 'faint' }
}

/**
 * The coverage to show for a course whose level has not been chosen yet.
 *
 * The picker shows one entry per course now, so it has to say something
 * about "English A: Literature" before it knows whether that means SL or HL.
 * Reading the first level in the list meant reading HL, which has nothing in
 * it, and printing "No questions yet" over a course with a hundred and sixty
 * questions at SL. The best of the levels is the honest answer to "is there
 * anything here", which is the question the label exists to answer.
 */
export function bestCoverage(coverage, names) {
  let best = null
  for (const name of names) {
    const entry = coverage?.[name]
    if (!entry) continue
    if (!best || (entry.questions || 0) > (best.questions || 0)) best = entry
  }
  return best
}

export const COVERAGE_TONE = {
  good: 'var(--status-proficient)',
  part: 'var(--status-developing)',
  faint: 'var(--text-faint)',
}
