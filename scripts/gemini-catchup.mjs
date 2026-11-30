/**
 * Everything Gemini was meant to do and did not, because its credit ran out.
 *
 *   1. Disputed questions dropped with "no Gemini credit left to rule" go
 *      back to Gemini (--rerule); the ones it agrees with are published.
 *   2. Courses whose audit sample was skipped get one (--live, so a question
 *      Gemini rejects is taken out of the app too).
 *   3. Predicted papers (version 1) never audited are audited; a rejected one
 *      stops being shown.
 *   4. Digital Society's eight subtopics emptied by retire-calculations.mjs
 *      are written again (the writer no longer sets calculations there).
 *
 * Everything shares the spending ledger, so the caps hold across all of it.
 * Anything Gemini could not reach (quota, overload) is left as it was found
 * and this can simply be run again.
 *
 *   node scripts/gemini-catchup.mjs --claude-cap 336 --gemini-cap 53
 *
 * Caps are against ledger() in scripts/content/models.mjs, which includes the
 * starting balance in content-runs/spend.json, not spend.jsonl alone.
 */

import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const RUNS = path.join(ROOT, 'content-runs')
const LOGS = path.join(RUNS, 'logs')
const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`)
  return i === -1 ? d : process.argv[i + 1]
}
const caps = ['--claude-cap', arg('claude-cap', '325'), '--gemini-cap', arg('gemini-cap', '53')]
const PARALLEL = Number(arg('parallel', 4))

const COURSES = [
  'English A: Language & Literature', 'English A: Literature', 'Arabic A: Language & Literature', 'Arabic A: Literature',
  'French A: Literature', 'Spanish A: Literature', 'French A: Language & Literature', 'Spanish A: Language & Literature',
  'Mandarin A: Language & Literature', 'Literature and Performance', 'Classical Languages: Latin', 'Classical Languages: Classical Greek',
  'Arabic B', 'French B', 'Spanish B', 'English B', 'Mandarin B',
  'Spanish ab initio', 'English ab initio', 'French ab initio', 'Arabic ab initio', 'Mandarin ab initio',
  'Business Management', 'Economics', 'Geography', 'History', 'Psychology', 'Environmental Systems and Societies',
  'Global Politics', 'Philosophy', 'Social and Cultural Anthropology', 'World Religions', 'Digital Society',
  'Biology', 'Chemistry', 'Physics', 'Computer Science', 'Design Technology', 'Sports, Exercise, and Health Science',
  'Math Applications & Interpretation', 'Math Analysis & Approaches',
  'Theatre', 'Visual Arts', 'Dance', 'Film', 'Music',
]
const slugOf = (c) => c.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const read = (f) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(RUNS, f), 'utf8'))
  } catch {
    return null
  }
}

const jobs = []

// 1 and 2: content. Physics lives in two state files; Theme A's pilot is its own.
for (const course of COURSES) {
  const runs = course === 'Physics' ? [['physics', []], ['physics-rest', ['--run', 'physics-rest', '--exclude-codes', 'A.1,A.2,A.3']]] : [[slugOf(course), []]]
  for (const [file, extra] of runs) {
    const s = read(`${file}.json`)
    if (!s?.questions) continue
    const dropped = s.questions.filter((x) => x.status === 'failed' && /no Gemini credit/.test(x.ruling || '')).length
    const unaudited = s.questions.filter((x) => (x.status === 'published' || x.status === 'passed') && !x.audit).length
    const audited = s.questions.filter((x) => x.audit).length
    // An audit is owed when the course never had one, or this week's growth skipped it.
    const auditOwed = audited === 0 || /audit skipped/.test(fs.existsSync(path.join(LOGS, `grow-${file.replace(/-rest$/, '')}.log`)) ? fs.readFileSync(path.join(LOGS, `grow-${file.replace(/-rest$/, '')}.log`), 'utf8') : '')
    if (!dropped && !(auditOwed && unaudited)) continue
    const base = ['scripts/build-content.mjs', '--course', course, ...extra, ...caps]
    const steps = []
    if (dropped) steps.push([...base, '--rerule', '--stage', 'rule'])
    if (auditOwed && unaudited) steps.push([...base, '--stage', 'audit', '--live', '--audit', '20'])
    steps.push([...base, '--stage', 'publish'])
    jobs.push({ name: `content: ${file}`, why: `${dropped} to rule${auditOwed ? ', audit owed' : ''}`, steps })
  }
}

// 3: papers.
for (const course of COURSES) {
  const name = course === 'History' ? 'History 2028' : course
  const s = read(`papers-${slugOf(name)}.json`)
  if (!s?.sections) continue
  const papers = {}
  for (const [k, v] of Object.entries(s.sections)) {
    const m = k.match(/^(.*-v(\d+))-s\d+$/)
    if (!m) continue
    papers[m[1]] ||= { v: Number(m[2]), ok: true }
    papers[m[1]].ok &&= v.status === 'checked'
  }
  const owed = Object.entries(papers).filter(([id, p]) => p.v === 1 && p.ok && !s.audits?.[id]).length
  if (!owed) continue
  jobs.push({ name: `papers: ${name}`, why: `${owed} papers to audit`, steps: [['scripts/build-papers.mjs', '--course', name, '--stage', 'audit', '--audit-versions', '1', ...caps]] })
}

// 4: Digital Society's emptied subtopics, written again in a run of their own.
const DS = [
  'Computing power, miniaturisation and trends', 'Embedded systems and the internet of things', 'Filter bubbles and echo chambers',
  'Hardware components and computer systems', 'Digital technology as an environmental solution', 'Energy and carbon footprint of digital systems',
  'Screen time, mental health and digital wellbeing', 'The gig economy and changing work',
]
if (!process.argv.includes('--no-refill')) {
  const ds = ['scripts/build-content.mjs', '--course', 'Digital Society', '--run', 'digital-society-refill', '--subtopics', DS.join('|'), ...caps]
  jobs.unshift({ name: 'refill: Digital Society', why: '8 empty subtopics', steps: [[...ds, '--audit', '20'], [...ds, '--stage', 'publish']] })
}

if (process.argv.includes('--list')) {
  for (const j of jobs) console.log(`${j.name}  (${j.why})`)
  console.log(`${jobs.length} jobs`)
  process.exit(0)
}

fs.mkdirSync(LOGS, { recursive: true })
const STATUS = path.join(RUNS, 'gemini-catchup-status.json')
const status = Object.fromEntries(jobs.map((j) => [j.name, 'waiting']))
const write = () => fs.writeFileSync(STATUS, JSON.stringify({ updated: new Date().toISOString(), status }, null, 1))
write()

const runStep = (step, log) =>
  new Promise((resolve) => {
    const child = spawn('node', step, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
    child.stdout.on('data', (d) => fs.appendFileSync(log, d))
    child.stderr.on('data', (d) => {
      if (!/MODULE_TYPELESS|Reparsing as ES module|"type": "module"|trace-warnings/.test(String(d))) fs.appendFileSync(log, d)
    })
    child.on('close', resolve)
  })

const queue = [...jobs]
await Promise.all(
  Array.from({ length: PARALLEL }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const log = path.join(LOGS, `catchup-${job.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.log`)
      status[job.name] = 'running'
      write()
      let failed = null
      for (const step of job.steps) {
        fs.appendFileSync(log, `\n$ node ${step.join(' ')}\n`)
        const code = await runStep(step, log)
        if (code !== 0) {
          failed = code
          break
        }
      }
      status[job.name] = failed == null ? 'done' : `failed (exit ${failed})`
      write()
    }
  })
)
console.log('catch-up finished', JSON.stringify(status, null, 1))
