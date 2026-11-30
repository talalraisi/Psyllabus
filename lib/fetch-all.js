/**
 * Every row a query matches, not only the first thousand.
 *
 * The API stops at 1,000 rows a request and says nothing about the rest. A
 * subject's question bank passed that (Math AA HL holds over 5,000), so the
 * test builder thought most subtopics were empty and quizzes only ever drew
 * from the first slice. This asks page by page until a short page comes back.
 *
 * `build` makes a fresh query each time (a query cannot be reused once run):
 *
 *   const { data, error } = await fetchAll(() =>
 *     supabase.from('questions').select('id, subtopic').eq('subject', s))
 *
 * Ordered by id so no row lands on two pages or none. A source without an id
 * (a function's result) names columns that are unique together instead:
 * fetchAll(() => supabase.rpc('subtopic_coverage'), { order: ['subject', 'subtopic'] })
 */
export const PAGE = 1000

// Pages asked for at once after the first: a big subject is a handful of
// pages, and one round trip for them all beats one each.
const AHEAD = 4

export async function fetchAll(build, { order = 'id' } = {}) {
  const page = (k) => {
    let query = build()
    for (const column of [order].flat()) query = query.order(column)
    return query.range(k * PAGE, (k + 1) * PAGE - 1)
  }
  const rows = []
  for (let k = 0; ; ) {
    // The first page alone: most queries fit in it.
    const batch = k === 0 ? [page(0)] : Array.from({ length: AHEAD }, (_, i) => page(k + i))
    const results = await Promise.all(batch)
    for (const { data, error } of results) {
      if (error) return { data: rows.length ? rows : null, error }
      rows.push(...(data || []))
      if (!data || data.length < PAGE) return { data: rows, error: null }
    }
    k += batch.length
  }
}
