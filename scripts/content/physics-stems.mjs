/**
 * Physics questions that tell you how to do them.
 *
 * Testers found Physics stems that name the equation or law to use, define a
 * quantity the course expects you to know, or lay out the steps ("Using
 * R = R0 A^(1/3)…", "Emissivity is the ratio of…"). An IB paper gives the
 * situation and the data and leaves the physics to you. This finds those
 * stems (Haiku, cheap) and rewrites only them (Sonnet), keeping the scenario,
 * every number and what is asked, so the options, answer and markscheme
 * still hold.
 *
 *   node scripts/content/physics-stems.mjs --claude-cap <total $>          find + rewrite, writes a review file
 *   node scripts/content/physics-stems.mjs --verify --claude-cap <total $>  asks of each rewrite: can it still be answered?
 *   node scripts/content/physics-stems.mjs --apply                          writes the checked rewrites to the bank
 *
 * State and the before/after of every change are kept in
 * content-runs/physics-stems/ (not committed), so it resumes and can be undone.
 */

import fs from 'node:fs'
import path from 'node:path'
import { loadEnv, connect } from '../db.mjs'
import { runClaude, claudeParams, RUNS } from './models.mjs'

loadEnv()
const args = process.argv.slice(2)
const flag = (name) => {
  const i = args.indexOf(name)
  return i === -1 ? null : args[i + 1]
}
const CAP = Number(flag('--claude-cap') || 0)
const DIR = path.join(RUNS, 'physics-stems')
fs.mkdirSync(DIR, { recursive: true })
const file = (name) => path.join(DIR, name)
const load = (name, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(file(name), 'utf8'))
  } catch {
    return fallback
  }
}
const save = (name, data) => fs.writeFileSync(file(name), JSON.stringify(data, null, 1))
const state = load('state.json', {})
const keep = () => save('state.json', state)

const IB_STYLE = `You review questions for IB Diploma Physics (the course first examined in 2025).

A real IB paper describes a situation and gives the data, and expects the student to know which physics applies. It does NOT:
- name the equation, law or principle to use ("Using F = ma", "Apply conservation of momentum", "using R = R0 A^(1/3)")
- state an equation that is in the IB Physics data booklet or that the syllabus expects students to know
- define a standard syllabus quantity the student should already know ("Emissivity is the ratio of…", "Specific heat capacity is the energy needed…")
- lay out the steps ("First find the current, then use it to find…")

It MAY, and these are fine:
- give numerical data, including constants
- give an equation or model that is NOT on the syllabus and specific to the question, which the student could not be expected to know
- state assumptions ("air resistance is negligible", "treat helium as an ideal gas")
- say which quantity to find, or split a question into parts`

const CLASSIFY_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          n: { type: 'integer' },
          gives_method: { type: 'boolean' },
          phrase: { type: 'string' },
        },
        required: ['n', 'gives_method', 'phrase'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
}

const REWRITE_SCHEMA = {
  type: 'object',
  properties: {
    changed: { type: 'boolean' },
    stem: { type: 'string' },
    why: { type: 'string' },
  },
  required: ['changed', 'stem', 'why'],
  additionalProperties: false,
}

const numbers = (s) => (String(s).match(/\d+(?:\.\d+)?/g) || [])

async function bank() {
  const c = await connect({ quiet: true })
  const { rows } = await c.query(
    `select id, subject, stem, options, correct_answer, question_type, marks
       from questions where verified and subject in ('Physics SL', 'Physics HL') order by id`
  )
  await c.end()
  // SL is mostly a copy of HL: one review per distinct stem.
  const byStem = new Map()
  for (const r of rows) {
    if (!byStem.has(r.stem)) byStem.set(r.stem, { ...r, ids: [] })
    byStem.get(r.stem).ids.push(r.id)
  }
  return [...byStem.values()]
}

const optionsText = (q) => (Array.isArray(q.options) && q.options.length ? '\nOptions:\n' + q.options.map((o) => `${o.id}) ${o.text}`).join('\n') : '')

async function find(questions) {
  if (state.flagged) return state.flagged
  const groups = []
  for (let i = 0; i < questions.length; i += 25) groups.push(questions.slice(i, i + 25))
  const requests = groups.map((g, gi) => ({
    custom_id: `c${gi}`,
    params: claudeParams({
      model: 'claude-haiku-5-5',
      effort: 'low',
      maxTokens: 6000,
      system: [IB_STYLE, 'For each numbered question stem, say whether it gives the method away in one of the ways an IB paper does not (gives_method), and quote the giveaway words in phrase (empty when it does not). When unsure, answer false.'],
      user: g.map((q, k) => `[${k}] ${q.stem}`).join('\n\n'),
      schema: CLASSIFY_SCHEMA,
    }),
  }))
  const out = await runClaude(requests, {
    cap: CAP,
    note: 'physics stems: find',
    batchId: state.findBatch,
    onSubmit: (id) => {
      state.findBatch = id
      keep()
    },
  })
  const flagged = []
  groups.forEach((g, gi) => {
    for (const it of out[`c${gi}`]?.data?.items || []) {
      const q = g[it.n]
      if (q && it.gives_method && it.phrase.trim()) flagged.push({ stem: q.stem, phrase: it.phrase })
    }
  })
  state.flagged = flagged
  keep()
  return flagged
}

async function rewrite(questions, flagged) {
  if (state.rewrites) return state.rewrites
  const byStem = new Map(questions.map((q) => [q.stem, q]))
  const list = flagged.map((f) => ({ ...byStem.get(f.stem), phrase: f.phrase })).filter((q) => q.ids)
  const requests = list.map((q, i) => ({
    custom_id: `r${i}`,
    params: claudeParams({
      model: 'claude-sonnet-5-5',
      effort: 'low',
      maxTokens: 3000,
      system: [
        IB_STYLE,
        `Rewrite the question stem so it reads like a real IB paper: take out what gives the method away, and nothing else.
- Keep the situation, every numerical value, every unit and exactly what is asked, so the options, the answer and the markscheme stay correct.
- An equation the student is expected to know or that is in the data booklet goes. An equation specific to this question that is not on the syllabus stays.
- Keep the plain-text notation the stem already uses (10^-15, v_0, R_0). Do not add LaTeX or new numbers.
- If nothing actually needs to change, set changed to false and return the stem as it is.
In why, say in a few words what you took out.`,
      ],
      user: `Flagged words: ${q.phrase}\n\nStem:\n${q.stem}${optionsText(q)}\nCorrect answer: ${q.correct_answer}`,
      schema: REWRITE_SCHEMA,
    }),
  }))
  const out = await runClaude(requests, {
    cap: CAP,
    note: 'physics stems: rewrite',
    batchId: state.rewriteBatch,
    onSubmit: (id) => {
      state.rewriteBatch = id
      keep()
    },
  })
  const rewrites = []
  list.forEach((q, i) => {
    const r = out[`r${i}`]?.data
    if (!r?.changed || !r.stem?.trim() || r.stem.trim() === q.stem.trim()) return
    const next = r.stem.trim()
    // Checks a rewrite must pass: no new numbers, still a question of some
    // length, nothing invented.
    const before = new Set(numbers(q.stem))
    const invented = numbers(next).filter((n) => !before.has(n))
    const problem = invented.length
      ? `new numbers ${invented.join(', ')}`
      : next.length < q.stem.length * 0.4
        ? 'much shorter'
        : null
    rewrites.push({ ids: q.ids, before: q.stem, after: next, why: r.why, answer: q.correct_answer, problem })
  })
  state.rewrites = rewrites
  keep()
  return rewrites
}

const VERIFY_SCHEMA = {
  type: 'object',
  properties: {
    answerable: { type: 'boolean' },
    why: { type: 'string' },
  },
  required: ['answerable', 'why'],
  additionalProperties: false,
}

/**
 * Taking the method out can take out something the question needs: a
 * moment of inertia of ½MR² is given on real papers, not known. Each rewrite
 * is read against the original and the answer: could a student with the IB
 * Physics data booklet still reach exactly this answer from the new stem?
 */
async function verify() {
  const list = (state.rewrites || []).filter((r) => !r.problem)
  const requests = list.map((r, i) => ({
    custom_id: `v${i}`,
    params: claudeParams({
      model: 'claude-sonnet-5-5',
      effort: 'low',
      maxTokens: 1500,
      system: [
        `You check edits to IB Diploma Physics questions (2025 course). An edit removed words that gave the method away. Decide whether a strong student who has only the new stem, any options, and the IB Physics data booklet (equations and constants), and who knows the syllabus, can still reach exactly the given correct answer. Answer false if the edit removed information the question needs that is not in the data booklet and not something the syllabus expects students to know (for example a shape's moment of inertia, a model specific to the question, a value, an assumption, or the point of a find-the-error question). In why, say briefly what is missing, or "fine".`,
      ],
      user: `ORIGINAL STEM:\n${r.before}\n\nNEW STEM:\n${r.after}\n\nCorrect answer: ${r.answer ?? '(see original)'}`,
      schema: VERIFY_SCHEMA,
    }),
  }))
  const out = await runClaude(requests, {
    cap: CAP,
    note: 'physics stems: verify',
    batchId: state.verifyBatch,
    onSubmit: (id) => {
      state.verifyBatch = id
      keep()
    },
  })
  list.forEach((r, i) => {
    const v = out[`v${i}`]?.data
    r.verified = v ? v.answerable : false
    r.verifyWhy = v ? v.why : out[`v${i}`]?.error || 'no answer'
    if (!r.verified) r.problem = `would no longer be answerable: ${r.verifyWhy}`
  })
  keep()
  const ok = (state.rewrites || []).filter((r) => !r.problem)
  console.log(`${ok.length} rewrites pass, ${state.rewrites.length - ok.length} held back`)
  fs.writeFileSync(
    file('review.txt'),
    state.rewrites.map((r) => `${r.problem ? `HELD BACK (${r.problem})` : 'OK'} · ${r.why}\nBEFORE: ${r.before}\nAFTER:  ${r.after}\n`).join('\n')
  )
}

async function apply() {
  const rewrites = (state.rewrites || []).filter((r) => !r.problem && r.verified)
  if (!rewrites.length) return console.log('Nothing to apply. Run without --apply first.')
  const c = await connect({ quiet: true })
  let n = 0
  for (const r of rewrites) {
    const { rowCount } = await c.query(
      `update questions set stem = $1, recheck_note = 'Stem made exam-style: method no longer given (physics-stems)'
        where id = any($2::uuid[]) and stem = $3`,
      [r.after, r.ids, r.before]
    )
    n += rowCount
  }
  await c.end()
  save(`applied-${Date.now()}.json`, rewrites)
  console.log(`Updated ${n} questions (${rewrites.length} distinct stems). Before/after kept in ${DIR}.`)
}

if (args.includes('--apply')) {
  await apply()
} else if (args.includes('--verify')) {
  if (!CAP) throw new Error('Give --claude-cap: the ledger total plus what may be spent.')
  // Rewrites made before the answer was kept: read it back.
  const missing = (state.rewrites || []).filter((r) => r.answer == null)
  if (missing.length) {
    const c = await connect({ quiet: true })
    const { rows } = await c.query('select id, correct_answer from questions where id = any($1::uuid[])', [missing.map((r) => r.ids[0])])
    await c.end()
    const byId = new Map(rows.map((x) => [x.id, x.correct_answer]))
    for (const r of missing) r.answer = byId.get(r.ids[0]) ?? null
    keep()
  }
  await verify()
} else {
  if (!CAP) throw new Error('Give --claude-cap: the ledger total plus what may be spent.')
  const questions = await bank()
  console.log(`${questions.length} distinct Physics stems`)
  const flagged = await find(questions)
  console.log(`${flagged.length} give the method away`)
  const rewrites = await rewrite(questions, flagged)
  const ok = rewrites.filter((r) => !r.problem)
  console.log(`${rewrites.length} rewritten, ${ok.length} pass the checks, ${rewrites.length - ok.length} held back`)
  const review = rewrites
    .map((r) => `${r.problem ? `HELD BACK (${r.problem})` : 'OK'} · ${r.why}\nBEFORE: ${r.before}\nAFTER:  ${r.after}\n`)
    .join('\n')
  fs.writeFileSync(file('review.txt'), review)
  console.log(`Review: ${file('review.txt')}`)
}
