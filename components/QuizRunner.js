'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import SymbolKeys from '@/components/SymbolKeys'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import CopyButton from '@/components/CopyButton'
import QuestionMenu from '@/components/QuestionMenu'
import MathText from '@/components/MathText'
import CodeText from '@/components/CodeText'
import Calculator from '@/components/Calculator'
import QuizBrief from '@/components/QuizBrief'
import { useStudyClock } from '@/lib/use-study-clock'
import MarkScheme from '@/components/MarkScheme'
import CountUp from '@/components/CountUp'
import HeatBadge from '@/components/HeatBadge'
import QuestionFigure from '@/components/QuestionFigure'
import QuestionStimulus from '@/components/QuestionStimulus'
import ReportQuestion from '@/components/ReportQuestion'
import { EmptyState, SkeletonQuiz } from '@/components/PageShell'
import { fetchAll } from '@/lib/fetch-all'
import { readOpenQuiz, saveOpenQuiz, clearOpenQuiz } from '@/lib/quiz-resume'
import { IconCheck, IconClose } from '@/components/Icons'
import { gradeAnswer, feedbackFor } from '@/lib/grading'
import { createClient } from '@/lib/supabase'
import {
  statusFromPoints,
  masteryTarget,
  pointsForQuestion,
  heatOf,
  pointsToNextLevel,
  masteryFraction,
  MASTERY_TARGET,
  STATUS_LABELS,
  STATUS_COLORS,
  STATUS_TEXT_COLORS,
  displaySubtopic,
  evidenceConfidence,
  CONFIDENCE_LABELS,
  ACCURACY_FLOORS,
  RECENT_WINDOW,
  MIN_RECENT_FOR_CAP,
} from '@/lib/progress'
import { getCurrentUser } from '@/lib/auth'
import { getSyllabus, getProfile } from '@/lib/cache'
import { paperById, typesForStyle } from '@/lib/papers'
import { buildEffectiveProgressMap } from '@/lib/decay'
import { progressKey, HEAT_RANGES } from '@/lib/progress'
import { AskSyllabi } from '@/components/syllabi/SyllabiDrawer'
import { StreakLine } from '@/components/Streak'
import { markStudied } from '@/lib/streak'

const PHASE = {
  loading: 'loading',
  empty: 'empty',
  predict: 'predict',
  quiz: 'quiz',
  results: 'results',
}

const SUBTOPIC_COUNT = 10
const MOCK_COUNT = 15
const MISTAKES_COUNT = 15
// Spaced-repetition intervals in days, indexed by consecutive correct reviews
/**
 * Spacing between reviews of a question you got wrong: tomorrow, then three
 * days, then five. Get it right three times running and it leaves the bank.
 *
 * A mistake bank that only grows is a list nobody opens. Three correct recalls
 * spread over nine days is decent evidence the gap has closed, and anything
 * still shaky comes straight back the next time the question is drawn in a
 * normal quiz.
 */
/** One question as plain text: stem, options, and the answer if it is known. */
function questionAsText(question, { includeAnswer = false } = {}) {
  const opts = (question.options || []).map((o) => `${o.id}) ${o.text}`).join('\n')
  // The extract goes with it. Copying a question about an unseen text without
  // the text produces something nobody can answer later.
  const parts = [question.stimulus, question.stem, opts]
  if (includeAnswer) {
    parts.push(`Answer: ${question.correct_answer}`)
    if (question.explanation) parts.push(question.explanation)
  }
  return parts.filter(Boolean).join('\n')
}

/**
 * What Syllabi is asked when a student wants help with a question they have
 * already answered: the question, what they put, and the right answer. Only
 * ever offered after answering, so it cannot be used to get the answer first.
 * Kept inside one message's length; a long extract is cut.
 */
function askAbout(question, given, correct) {
  const picked = (question.options || []).find((o) => o.id === given)
  const mine = picked ? `${picked.id}) ${picked.text}` : String(given ?? '').trim() || '(no answer)'
  const right = (question.options || []).find((o) => o.id === question.correct_answer)
  const answer = right ? `${right.id}) ${right.text}` : question.correct_answer ?? (question.accepted_answers || [])[0] ?? ''
  const body = questionAsText(question).slice(0, 1200)
  return [
    correct ? `I got this ${question.subject || ''} question right, but I want to understand it properly.` : `I got this ${question.subject || ''} question wrong.`,
    '',
    body,
    '',
    `My answer: ${mine}`.slice(0, 200),
    `Correct answer: ${answer}`.slice(0, 200),
    '',
    correct
      ? 'Explain why it is right and what the examiner is testing, then give me a harder one like it.'
      : 'Explain where I went wrong and how to get it right next time, then give me a similar question to try.',
  ].join('\n')
}

/** The whole paper, for pasting into notes or a revision doc. */
function paperAsText(graded) {
  return graded
    .map((g, i) => `${i + 1}. ${questionAsText(g.question, { includeAnswer: true })}`)
    .join('\n\n')
}

const REVIEW_INTERVALS = [1, 3, 5]
const REVIEWS_TO_CLEAR = 3
const DAY_MS = 24 * 60 * 60 * 1000

function shuffle(list) {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function formatClock(totalSeconds) {
  const s = Math.max(0, totalSeconds)
  const m = Math.floor(s / 60)
  return `${m}:${String(s % 60).padStart(2, '0')}`
}

// Bands live in lib/progress.js so the quiz, the heatmap and the legend can
// never disagree about what a score means.

function Spinner() {
  return (
    <span
      className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent align-middle opacity-70"
      aria-hidden="true"
    />
  )
}

/* Words that say what a question is about, not how it is asked. */
const STOP = new Set('which what when where while their there these those about above after again being below between both could does doing during each from further have having into itself more most other over same should some such than that then them they this through under until very were will with your answer answers calculate determine estimate explain outline state show shown value values following figure diagram table given using correct option options statement statements student students question questions mass time energy force graph'.split(' '))

function scenarioWords(stem) {
  return new Set(
    String(stem || '')
      .toLowerCase()
      .replace(/[^a-z\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 5 && !STOP.has(w))
      .slice(0, 30)
  )
}

/** Share of the smaller set's words found in the other: 1 is the same scenario. */
function overlap(a, b) {
  if (!a?.size || !b?.size) return 0
  let n = 0
  for (const w of a) if (b.has(w)) n++
  return n / Math.min(a.size, b.size)
}

/**
 * `count` questions from `pool`, in pool order, skipping any that read as the
 * same scenario as one already chosen; the least alike fill any gap.
 */
function spreadOut(pool, count, wordsOf) {
  const chosen = []
  const skipped = []
  for (const q of pool) {
    if (chosen.length >= count) break
    const w = wordsOf(q)
    if (chosen.some((c) => overlap(w, wordsOf(c)) >= 0.5)) skipped.push(q)
    else chosen.push(q)
  }
  skipped.sort((a, b) => Math.max(0, ...chosen.map((c) => overlap(wordsOf(a), wordsOf(c)))) - Math.max(0, ...chosen.map((c) => overlap(wordsOf(b), wordsOf(c)))))
  return [...chosen, ...skipped].slice(0, count)
}

export default function QuizRunner({
  subject,
  topic,
  subtopic,
  mode = 'subtopic',
  count,
  topics,
  subjects,
  timed: timedProp = false,
  focus = null,
  difficulty = null,
  qtype = null,
  order = null,
  minutes = null,
  subtopics = null,
  /** 'exam' marks at the end; 'practice' marks each question as you go. */
  review = 'exam',
  /**
   * How it is being sat, from the test builder: 'exam' (a countdown, marked
   * at the end), 'test' (a stopwatch, marked at the end, with the time each
   * question and mark took), or 'practice' (no clock, marked as you go).
   */
  sit = null,
  hintsAllowed = true,
  level = null,
  paper = null,
  backHref = '/dashboard',
}) {
  // The typed-answer box, for the symbol keyboard to type into.
  const answerRef = useRef(null)
  const [phase, setPhase] = useState(PHASE.loading)
  const [emptyMessage, setEmptyMessage] = useState('')
  const [questions, setQuestions] = useState([])
  const [mistakeRowsById, setMistakeRowsById] = useState({})
  // Which of this quiz's questions are here because you got them wrong before.
  const [redemptionIds, setRedemptionIds] = useState(() => new Set())
  const [calcOpen, setCalcOpen] = useState(false)
  // Paused: the clock stops and the question is hidden until Resume.
  const [paused, setPaused] = useState(false)
  // The in-page "leave or finish?" panel (the viewer has no confirm()).
  const [leaving, setLeaving] = useState(false)
  // Drawn once the result screen is on the page, so the ring closes in front
  // of the student rather than being already closed when they arrive.
  const [ringLive, setRingLive] = useState(false)
  // The ones you got right, folded away until asked for.
  const [showRight, setShowRight] = useState(false)
  const [currentIndex, setCurrentIndex] = useState(0)
  const [answers, setAnswers] = useState({})
  const [results, setResults] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [userId, setUserId] = useState(null)
  const [secondsLeft, setSecondsLeft] = useState(null)
  const [hintsShown, setHintsShown] = useState({})
  // Questions Syllabi was asked about before they were answered: a right
  // answer to one of these was not the student's alone, so it pays no points.
  const [assisted, setAssisted] = useState({})
  // Practice mode only: questionId → grading result, once marked.
  const [revealed, setRevealed] = useState({})
  const router = useRouter()
  const supabase = createClient()

  // A paper is sat under exam conditions by definition.
  const timed = mode === 'mock' || mode === 'paper' || timedProp
  // Test mode's stopwatch: seconds spent on the paper, pauses left out.
  const [watch, setWatch] = useState(0)
  useEffect(() => {
    if (phase !== PHASE.quiz || sit !== 'test' || paused || leaving) return
    const id = setInterval(() => setWatch((w) => w + 1), 1000)
    return () => clearInterval(id)
  }, [phase, sit, paused, leaving])
  // Time on this quiz counts toward study time even if it is never finished:
  // leaving part-way saves what was spent (lib/use-study-clock.js). A finished
  // quiz records its own length, so that one is discarded instead.
  const clock = useStudyClock({ running: phase === PHASE.quiz && !paused && !leaving, subject: subject || null, subtopic: subtopic || null })
  const [curriculumId, setCurriculumId] = useState('IB')
  const paperDefinition = mode === 'paper' && paper ? paperById(subject, curriculumId, paper) : null
  const timeLimitRef = useRef(null)
  const questionTimesRef = useRef({})
  const lastSwitchRef = useRef(null)
  const finishRef = useRef(null)
  const answersRef = useRef({})
  const hrefRef = useRef(null)

  // A test fills the screen: no sidebar or menus to wander off through
  // (html.quiz-focus in globals.css). Leave, Finish and the results bring
  // them back.
  useEffect(() => {
    if (phase !== PHASE.quiz) return
    document.documentElement.classList.add('quiz-focus')
    return () => document.documentElement.classList.remove('quiz-focus')
  }, [phase])

  useEffect(() => {
    // This test's own address, taken now: by the time a page that is being
    // left saves the test, the address bar already shows where you went.
    hrefRef.current = window.location.pathname + window.location.search
    async function load() {
      const user = await getCurrentUser(supabase)
      if (!user) {
        router.push('/login')
        return
      }
      setUserId(user.id)

      // Back to a test you left part-way: the same questions, your answers,
      // the question you were on and the clock where it stopped. It carries on.
      const kept = readOpenQuiz(user.id)
      if (kept && kept.href === hrefRef.current && kept.questionIds?.length) {
        const [{ data: rows }, profileRow] = await Promise.all([
          supabase.from('questions').select('*').in('id', kept.questionIds),
          getProfile(supabase, user.id),
        ])
        const byId = new Map((rows || []).map((q) => [q.id, q]))
        const restored = kept.questionIds.map((id) => byId.get(id)).filter(Boolean)
        if (restored.length) {
          setCurriculumId(profileRow?.curriculum || 'IB')
          setQuestions(restored)
          setMistakeRowsById(kept.mistakeRowsById || {})
          setRedemptionIds(new Set(kept.redemptionIds || []))
          answersRef.current = kept.answers || {}
          setAnswers(kept.answers || {})
          setHintsShown(kept.hintsShown || {})
          setAssisted(kept.assisted || {})
          setRevealed(kept.revealed || {})
          setCurrentIndex(Math.min(kept.currentIndex || 0, restored.length - 1))
          questionTimesRef.current = kept.questionTimes || {}
          timeLimitRef.current = kept.timeLimit ?? null
          setSecondsLeft(kept.secondsLeft ?? null)
          setWatch(kept.watch || 0)
          lastSwitchRef.current = Date.now()
          setPaused(false)
          setPhase(PHASE.quiz)
          return
        }
        // Its questions are gone (retired since): nothing to come back to.
        clearOpenQuiz()
      }

      if (mode === 'mistakes') {
        // !inner so the subject filter can be applied to the joined question
        // rather than pulled back and filtered here, which would interact
        // badly with the limit below.
        let query = supabase
          .from('mistakes')
          .select('*, questions!inner(*)')
          .eq('user_id', user.id)
          .lte('next_review_at', new Date().toISOString())
        if (subjects?.length) query = query.in('questions.subject', subjects)
        // Redemption can start a review of one subtopic's mistakes.
        if (subtopics?.length) query = query.in('questions.subtopic', subtopics)

        const { data: rows } = await query
          .order('next_review_at', { ascending: true })
          .limit(MISTAKES_COUNT)

        const withQuestions = (rows || []).filter((r) => r.questions)
        if (!withQuestions.length) {
          setEmptyMessage(
            subjects?.length
              ? `No reviews due in ${subjects.length === 1 ? subjects[0] : 'those subjects'} right now.`
              : 'No reviews due right now. Mistakes you make in quizzes will queue up here.'
          )
          setPhase(PHASE.empty)
          return
        }
        setMistakeRowsById(
          withQuestions.reduce((acc, r) => {
            acc[r.question_id] = r
            return acc
          }, {})
        )
        setQuestions(shuffle(withQuestions.map((r) => r.questions)))
        setPhase(PHASE.predict)
        return
      }

      const profileRow = await getProfile(supabase, user.id)
      const curriculum = profileRow?.curriculum || 'IB'
      setCurriculumId(curriculum)

      // Choose from the whole bank, not the first 1,000 rows the API sends:
      // only what choosing needs comes back here, and the chosen questions
      // are fetched in full once they are picked.
      const build = () => {
        let query = supabase
          .from('questions')
          .select('id, subject, topic, subtopic, difficulty, question_type')
          .eq('subject', subject)
          .eq('verified', true)
        if (mode === 'subtopic') query = query.eq('subtopic', subtopic)
        else if (mode === 'topic') query = query.eq('topic', topic)
        else if (mode === 'custom' && subtopics?.length) query = query.in('subtopic', subtopics)
        else if (mode === 'custom' && topics?.length) query = query.in('topic', topics)
        return query
      }

      const { data: questionRows } = await fetchAll(build)

      if (!questionRows?.length) {
        setEmptyMessage('We are still building the question bank for this area. Check back soon.')
        setPhase(PHASE.empty)
        return
      }

      let candidates = questionRows

      // Heat bands come from one definition shared with the test builder, so
      // picking "Burning" there cannot quietly select something else here.
      if (difficulty && HEAT_RANGES[difficulty]) {
        const [lo, hi] = HEAT_RANGES[difficulty]
        const banded = candidates.filter((q) => {
          const d = typeof q.difficulty === 'number' ? q.difficulty : 0.5
          return d > lo && d <= hi
        })
        if (banded.length) candidates = banded
      }

      // Only the kind of question you asked for. Filtering rather than
      // requiring, so choosing "short answer" in a subject that has none gives
      // you the paper anyway instead of an empty one.
      if (qtype && qtype !== 'all') {
        const typed = candidates.filter((q) => (q.question_type || 'mcq') === qtype)
        if (typed.length) candidates = typed
      }

      // A paper has a shape of its own: which question types it holds, which
      // half of the course it draws from, and how long it runs. It is applied
      // before anything else, because it is the whole point of sitting one.
      let paperDef = null
      if (mode === 'paper' && paper) {
        paperDef = paperById(subject, curriculum, paper)
        if (paperDef) {
          const types = typesForStyle(paperDef.style)
          if (types) {
            const typed = candidates.filter((q) => types.includes(q.question_type || 'mcq'))
            if (typed.length) candidates = typed
          }
          if (paperDef.scope === 'hl') {
            const syllabus = await getSyllabus(supabase, [subject])
            const hlBySubtopic = {}
            for (const row of syllabus || []) hlBySubtopic[row.subtopic] = !!row.hl_only
            const hlOnly = candidates.filter((q) => hlBySubtopic[q.subtopic])
            if (hlOnly.length) candidates = hlOnly
          }
        }
      }

      // Level splits an IB HL course into the half SL students also sit and
      // the extension on top of it. Which subtopics are which lives in the
      // syllabus, not on the question, so it is looked up here.
      if (level === 'core' || level === 'hl') {
        const syllabus = await getSyllabus(supabase, [subject])
        const hlBySubtopic = {}
        for (const row of syllabus || []) hlBySubtopic[row.subtopic] = !!row.hl_only
        const levelled = candidates.filter((q) =>
          level === 'hl' ? hlBySubtopic[q.subtopic] : !hlBySubtopic[q.subtopic]
        )
        if (levelled.length) candidates = levelled
      }

      // Focus draws only from subtopics at the relevant mastery level.
      if (focus) {
        const { data: progressRows } = await supabase
          .from('progress')
          .select('subject, subtopic, status, updated_at')
          .eq('user_id', user.id)
        const effective = buildEffectiveProgressMap(progressRows)
        const wanted =
          focus === 'weak'
            ? ['in_progress', 'confident', 'proficient', 'decaying']
            : focus === 'untested'
              ? ['not_started']
              : null

        if (wanted) {
          const focused = candidates.filter((q) => {
            const status = effective[progressKey(q.subject, q.subtopic)] || 'not_started'
            return wanted.includes(status)
          })
          if (focused.length) candidates = focused
        }
      }

      if (!candidates.length) candidates = questionRows

      const questionRowsFiltered = candidates
      const target =
        paperDef?.target ||
        count ||
        (mode === 'mock' ? MOCK_COUNT : mode === 'topic' ? 15 : SUBTOPIC_COUNT)

      // Serve unseen questions first so repeats only happen once this pool is
      // exhausted. Falls back to seen ones (oldest-seen first) to fill the paper.
      // Every answer you have given (a few hundred at most, and only yours are
      // readable), rather than a lookup on a pool that can run to thousands.
      const { data: seenRows } = await fetchAll(
        () => supabase.from('question_responses').select('question_id, created_at'),
        { order: 'id' }
      )
      seenRows?.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))

      const lastSeenAt = new Map()
      for (const r of seenRows || []) {
        if (!lastSeenAt.has(r.question_id)) lastSeenAt.set(r.question_id, r.created_at)
      }

      const unseen = shuffle(questionRowsFiltered.filter((q) => !lastSeenAt.has(q.id)))
      const seen = questionRowsFiltered
        .filter((q) => lastSeenAt.has(q.id))
        .sort((a, b) => new Date(lastSeenAt.get(a.id)) - new Date(lastSeenAt.get(b.id)))

      // Unseen first, then spread out: from a pool a few times the size of
      // the paper, each next question is the first that is not about the same
      // thing as one already chosen (two floating-buoy questions in one quiz,
      // and no pendulum in a quiz called "Mass-spring and pendulum systems").
      const ordered = [...unseen, ...seen]
      let picked = ordered.slice(0, target)
      if (ordered.length > target && mode !== 'paper') {
        const pool = ordered.slice(0, Math.max(target * 4, 40))
        const { data: stemRows } = await supabase.from('questions').select('id, stem').in('id', pool.map((q) => q.id))
        const words = new Map((stemRows || []).map((r) => [r.id, scenarioWords(r.stem)]))
        picked = spreadOut(pool, target, (q) => words.get(q.id))
      }
      const { data: fullRows } = await supabase
        .from('questions')
        .select('*')
        .in('id', picked.map((q) => q.id))
      const fullById = new Map((fullRows || []).map((q) => [q.id, q]))
      const drawn = picked.map((q) => fullById.get(q.id)).filter(Boolean)

      // How the paper is laid out once its questions are chosen. Unseen-first
      // is how they are picked; this is the order you sit them in.
      if (order === 'rising') {
        drawn.sort((a, b) => (a.difficulty ?? 0.5) - (b.difficulty ?? 0.5))
      } else if (order === 'falling') {
        drawn.sort((a, b) => (b.difficulty ?? 0.5) - (a.difficulty ?? 0.5))
      }

      /**
       * A couple of questions you got wrong, folded into the quiz you asked for.
       *
       * The mistake bank worked, and almost nobody opened it: a page you have
       * to remember to visit is a page that competes with revision rather than
       * being revision. So redemption comes to you — up to two due questions
       * from this subject, mixed in, marked the same as everything else.
       *
       * Two, not ten: a quiz that is mostly old wrong answers feels like being
       * told off, and this is supposed to be the part that clears your record.
       */
      let redeemed = []
      if (mode !== 'mistakes' && mode !== 'paper' && drawn.length >= 6) {
        const { data: dueRows } = await supabase
          .from('mistakes')
          .select('question_id, next_review_at, review_count, questions(*)')
          .eq('user_id', user.id)
          .eq('subject', subject)
          .lte('next_review_at', new Date().toISOString())
          .order('next_review_at', { ascending: true })
          .limit(4)

        const alreadyDrawn = new Set(drawn.map((q) => q.id))
        redeemed = (dueRows || [])
          .filter((r) => r.questions && !alreadyDrawn.has(r.question_id))
          .slice(0, Math.min(2, Math.floor(drawn.length / 4)))

        if (redeemed.length) {
          setMistakeRowsById((prev) => ({
            ...prev,
            ...Object.fromEntries(redeemed.map((r) => [r.question_id, r])),
          }))
        }
      }

      /**
       * Redemption questions are spaced out, never first and never close
       * together: the sixth question at the earliest, then at least five
       * more before the next. Shuffled in anywhere, one could land straight
       * after a question on the same thing, which reads as being asked twice.
       */
      let withRedemption = drawn
      if (redeemed.length) {
        withRedemption = [...drawn.slice(0, target - redeemed.length)]
        redeemed.forEach((r, k) => {
          withRedemption.splice(Math.min(withRedemption.length, 5 + k * 6), 0, r.questions)
        })
      }

      setRedemptionIds(new Set(redeemed.map((r) => r.question_id)))
      setQuestions(withRedemption)
      setPhase(PHASE.predict)
    }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, topic, subtopic, mode, count, topics?.join('|'), subtopics?.join('|'), subjects?.join('|'), focus, difficulty, level, paper, qtype, order])

  useEffect(() => {
    if (phase !== PHASE.results) return
    const id = requestAnimationFrame(() => setRingLive(true))
    return () => {
      cancelAnimationFrame(id)
      setRingLive(false)
    }
  }, [phase])

  /**
   * The quiz, from the keyboard.
   *
   * A student sits dozens of these in a session and every one was a mouse
   * journey: read, reach, click an option, reach again, click Next. Anyone
   * who has used a revision tool for an hour expects to answer with the
   * number keys and move on with Enter, and the flashcard review already
   * works that way — this is the screen where it matters more.
   *
   * Nothing fires while the answer box has focus, because there the digits
   * are the answer.
   */
  useEffect(() => {
    if (phase !== PHASE.quiz || paused || leaving) return
    const onKey = (e) => {
      const el = document.activeElement
      const typing =
        el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
      if (e.metaKey || e.ctrlKey || e.altKey) return
      // Talking to Syllabi in its drawer is not answering the quiz.
      if (el?.closest?.('[role="dialog"]')) return

      const q = questions[currentIndex]
      if (!q) return
      const given = answersRef.current[q.id]
      const answered = given != null && String(given).trim() !== ''
      const last = currentIndex === questions.length - 1

      if (!typing && q.options?.length) {
        // 1-4 and a-d both, because both are what people reach for.
        const byNumber = /^[1-9]$/.test(e.key) ? Number(e.key) - 1 : -1
        const byLetter = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase().charCodeAt(0) - 97 : -1
        const idx = byNumber >= 0 ? byNumber : byLetter
        const opt = idx >= 0 ? q.options[idx] : null
        if (opt) {
          e.preventDefault()
          selectAnswer(q.id, opt.id, { mark: true })
          return
        }
      }

      if (e.key === 'ArrowRight' || (e.key === 'Enter' && !typing)) {
        if (!answered) return
        e.preventDefault()
        if (last) finishQuiz()
        else goTo(currentIndex + 1)
        return
      }
      if (e.key === 'ArrowLeft' && !typing && currentIndex > 0) {
        e.preventDefault()
        goTo(currentIndex - 1)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  /**
   * Keep the test on this device as it goes (lib/quiz-resume.js), so leaving
   * the page, or the phone closing the tab, does not lose it.
   */
  const snapshot = () => ({
    href: hrefRef.current,
    title: [subject, mode === 'subtopic' ? subtopic : mode === 'topic' ? topic : null].filter(Boolean).join(' · ') || 'Your test',
    userId,
    questionIds: questions.map((q) => q.id),
    answers: answersRef.current,
    hintsShown,
    assisted,
    revealed,
    currentIndex,
    questionTimes: questionTimesRef.current,
    timeLimit: timeLimitRef.current,
    secondsLeft,
    watch,
    redemptionIds: [...redemptionIds],
    // Without the joined question: it is read again with the rest.
    mistakeRowsById: Object.fromEntries(Object.entries(mistakeRowsById).map(([id, r]) => [id, { ...r, questions: undefined }])),
  })
  const snapshotRef = useRef(snapshot)
  const keepRef = useRef(false)
  // Set once a test is marked or left: nothing may write it back after that.
  const droppedRef = useRef(false)
  const keep = phase === PHASE.quiz && Boolean(userId) && questions.length > 0 && !submitting
  // After every render, so the handlers below always see this one.
  useEffect(() => {
    snapshotRef.current = snapshot
    keepRef.current = keep
  })

  useEffect(() => {
    if (keepRef.current && !droppedRef.current) saveOpenQuiz(snapshotRef.current())
  }, [phase, answers, currentIndex, hintsShown, assisted, revealed, paused, leaving, secondsLeft, watch, questions])

  useEffect(() => {
    // The time on the question you were on counts up to the moment you left.
    const flush = () => {
      if (!keepRef.current || droppedRef.current) return
      if (lastSwitchRef.current != null) {
        const id = snapshotRef.current().questionIds[snapshotRef.current().currentIndex]
        const elapsed = Math.round((Date.now() - lastSwitchRef.current) / 1000)
        if (id) questionTimesRef.current[id] = (questionTimesRef.current[id] || 0) + elapsed
        lastSwitchRef.current = document.visibilityState === 'hidden' ? Date.now() : null
      }
      saveOpenQuiz(snapshotRef.current())
    }
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [])

  const startQuiz = () => {
    droppedRef.current = false
    questionTimesRef.current = {}
    lastSwitchRef.current = Date.now()
    if (timed) {
      // Your own limit if you set one, otherwise the sum of what the questions
      // are each worth in exam time.
      const budget = questions.reduce((sum, q) => sum + (q.time_budget_seconds || 90), 0)
      const limit = minutes ? Math.round(minutes * 60) : budget
      timeLimitRef.current = limit
      setSecondsLeft(limit)
    }
    setCurrentIndex(0)
    setAnswers({})
    setWatch(0)
    setPaused(false)
    setLeaving(false)
    setPhase(PHASE.quiz)
  }

  /** Stop the clock and hide the paper. Time on the current question stops too. */
  const pauseQuiz = () => {
    commitTime(questions[currentIndex]?.id)
    lastSwitchRef.current = null
    setCalcOpen(false)
    setPaused(true)
  }

  const resumeQuiz = () => {
    lastSwitchRef.current = Date.now()
    setPaused(false)
    setLeaving(false)
  }

  /** Leave without marking. The time spent still counts as study. */
  const leaveQuiz = () => {
    droppedRef.current = true
    clearOpenQuiz()
    clock.save()
    router.push(backHref)
  }

  // Countdown for timed mocks, auto-submits at zero. Stops while paused.
  useEffect(() => {
    if (phase !== PHASE.quiz || !timed || paused || leaving) return
    const interval = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(interval)
          finishRef.current?.()
          return 0
        }
        return s - 1
      })
    }, 1000)
    return () => clearInterval(interval)
  }, [phase, timed, paused, leaving])

  const commitTime = useCallback((questionId) => {
    const now = Date.now()
    if (lastSwitchRef.current != null && questionId) {
      const elapsed = Math.round((now - lastSwitchRef.current) / 1000)
      questionTimesRef.current[questionId] =
        (questionTimesRef.current[questionId] || 0) + elapsed
    }
    lastSwitchRef.current = now
  }, [])

  const goTo = (nextIndex) => {
    commitTime(questions[currentIndex]?.id)
    setCurrentIndex(nextIndex)
  }

  const selectAnswer = (questionId, optionId, { mark = false } = {}) => {
    // In practice mode an answer is final once given: marking it and then
    // letting you change it is not practice, it is a guess with a retry.
    if (review === 'practice' && revealed[questionId]) return
    setAnswers((prev) => {
      const next = { ...prev, [questionId]: optionId }
      answersRef.current = next
      return next
    })
    // Practice marks itself. A button that says "Check" is a step between
    // answering and finding out, and nobody wants that step: you have already
    // decided, and the only thing left is to be told.
    if (mark && review === 'practice') {
      const question = questions.find((x) => x.id === questionId)
      if (question) {
        setRevealed((prev) => ({ ...prev, [questionId]: gradeAnswer(question, optionId) }))
      }
    }
  }

  /**
   * Mark this one now.
   *
   * Exam mode holds everything back until the end, which is what sitting a
   * paper is like. Practice mode marks each question as you answer it, which
   * is what learning is like — the gap between getting it wrong and finding
   * out why is where the learning actually happens, and in exam mode that gap
   * is the whole paper long.
   */
  /**
   * Mark one typed answer.
   *
   * `given` can be passed in by the caller. The ref behind it is written
   * inside a state updater, which React runs when it processes the update
   * rather than when the keystroke happens — so on Enter it could still be
   * holding the value from before the last character. Reading straight off
   * the input removes the race instead of narrowing it.
   */
  const revealOne = (question, given = answersRef.current[question.id]) => {
    // Only practice marks as you go; a test or exam is marked at the end.
    if (review !== 'practice') return
    if (given == null || String(given).trim() === '') return
    const graded = gradeAnswer(question, given)
    setRevealed((prev) => ({ ...prev, [question.id]: graded }))
  }

  /**
   * Mark the paper. `early` is "finish here": only the questions answered so
   * far are marked and counted, so stopping at 12 of 20 gives a result out of
   * 12, not 12 right and 8 wrong for questions never seen.
   */
  const finishQuiz = useCallback(async (opts) => {
    if (!userId || submitting) return
    const early = opts?.early === true
    const currentAnswers = answersRef.current
    const answeredOne = (q) => currentAnswers[q.id] != null && String(currentAnswers[q.id]).trim() !== ''
    const sat = early ? questions.filter(answeredOne) : questions
    if (!sat.length) return
    setSubmitting(true)
    setPaused(false)
    setLeaving(false)
    if (lastSwitchRef.current != null) commitTime(questions[currentIndex]?.id)

    const graded = sat.map((q) => {
      const selected = currentAnswers[q.id] ?? null
      const { correct } = gradeAnswer(q, selected)
      return {
        question: q,
        selected,
        correct,
        timeSpent: questionTimesRef.current[q.id] || 0,
      }
    })

    const score = graded.filter((g) => g.correct).length
    const total = sat.length
    const accuracy = total ? score / total : 0
    const totalMarks = sat.reduce((sum, q) => sum + (q.marks || 1), 0)
    const elapsed = timed
      ? timeLimitRef.current - Math.max(0, secondsLeft ?? 0)
      : // Every question you spent time on, including ones left unanswered.
        Object.values(questionTimesRef.current).reduce((sum, t) => sum + t, 0)
    // Nothing asks for one any more; the column stays so old rows still read.
    const prediction = null

    const { data: attempt } = await supabase
      .from('quiz_attempts')
      .insert({
        user_id: userId,
        subject: subject || null,
        topic: topic || questions[0]?.topic || null,
        subtopic: mode === 'subtopic' ? subtopic : null,
        // DB constraint allows subtopic|topic|mock|mistakes
        // quiz_attempts.quiz_type is constrained to four values. A paper is a
        // timed mock as far as that column is concerned, so it is stored as one
        // rather than failing the insert at the moment the student finishes.
        quiz_type:
          mode === 'paper' ? 'mock' : mode === 'custom' ? (timed ? 'mock' : 'topic') : mode,
        predicted_score: prediction,
        score,
        total_questions: total,
        total_marks: totalMarks,
        accuracy,
        timed,
        time_limit_seconds: timed ? timeLimitRef.current : null,
        elapsed_seconds: elapsed,
        completed_at: new Date().toISOString(),
      })
      .select('id')
      .single()

    // The streak and today's minutes, everywhere they show, read again. The
    // attempt carries this quiz's length, so the clock's copy is dropped.
    if (attempt) {
      clock.discard()
      markStudied()
    }

    if (attempt) {
      await supabase.from('question_responses').insert(
        graded.map((g) => ({
          attempt_id: attempt.id,
          question_id: g.question.id,
          selected_answer: g.selected,
          is_correct: g.correct,
          time_spent_seconds: g.timeSpent,
        }))
      )
    }

    let earnedSummary = []
    let clearedFromBank = 0
    // Where this attempt's points came from, to show beside them.
    let pointsWhy = null

    // Award mastery points, then restate each touched subtopic from its running
    // total. Every subtopic this paper covered is scored on its own questions,
    // so a topic test or a mock updates each one separately.
    if (mode !== 'mistakes') {
      // Only correct answers pay, and the unique index on (user_id,
      // question_id) means each question pays exactly once however many times
      // it comes back. Ignoring the conflict is the whole anti-farming rule.
      const credits = graded
        .filter((g) => g.correct && !assisted[g.question.id])
        .map((g) => ({
          user_id: userId,
          question_id: g.question.id,
          subject: g.question.subject,
          subtopic: g.question.subtopic,
          points: pointsForQuestion(g.question.difficulty),
        }))

      // Which right answers had already paid on an earlier attempt: they pay
      // nothing now, and the result screen says so rather than leaving a
      // perfect score with a small number and no reason.
      let creditedBefore = new Set()
      if (credits.length) {
        const { data: prior } = await supabase
          .from('mastery_credits')
          .select('question_id')
          .eq('user_id', userId)
          .in('question_id', credits.map((c) => c.question_id))
        creditedBefore = new Set((prior || []).map((r) => r.question_id))
      }
      const byHeat = new Map()
      for (const g of graded) {
        if (!g.correct || assisted[g.question.id] || creditedBefore.has(g.question.id)) continue
        const h = heatOf(g.question.difficulty)
        const row = byHeat.get(h.key) || { label: h.label, each: h.points, n: 0 }
        row.n++
        byHeat.set(h.key, row)
      }
      pointsWhy = {
        paid: [...byHeat.values()],
        assisted: graded.filter((g) => g.correct && assisted[g.question.id]).length,
        repeats: credits.filter((c) => creditedBefore.has(c.question_id)).length,
        wrong: graded.filter((g) => !g.correct).length,
      }

      if (credits.length) {
        await supabase.from('mastery_credits').upsert(credits, {
          onConflict: 'user_id,question_id',
          ignoreDuplicates: true,
        })
      }

      // Re-read the totals rather than adding up locally: the insert above
      // silently drops questions already credited, so the database is the only
      // thing that knows what this attempt actually earned.
      const touched = [...new Set(graded.map((g) => `${g.question.subject}|||${g.question.subtopic}`))]
      const meta = new Map(
        graded.map((g) => [
          `${g.question.subject}|||${g.question.subtopic}`,
          { subject: g.question.subject, topic: g.question.topic, subtopic: g.question.subtopic },
        ])
      )

      const { data: creditRows } = await supabase
        .from('mastery_credits')
        .select('subject, subtopic, points')
        .eq('user_id', userId)
        .in(
          'subtopic',
          touched.map((k) => k.split('|||')[1])
        )

      const totals = new Map()
      for (const row of creditRows || []) {
        const key = `${row.subject}|||${row.subtopic}`
        totals.set(key, (totals.get(key) || 0) + Number(row.points))
      }

      // Which subtopics had at least one right answer. Fading clears only for
      // these: revisiting a subtopic and getting everything wrong is not
      // evidence that you still know it.
      const gotSomethingRight = new Set(
        graded.filter((g) => g.correct).map((g) => `${g.question.subject}|||${g.question.subtopic}`)
      )

      /**
       * What these subtopics were worth before this attempt.
       *
       * `progress` still holds the old totals here — only the upsert below
       * moves them — so this is the last moment the difference can be known.
       * Without it the result screen had nothing to subtract from and the
       * Points tile read 0 after every quiz anybody has ever sat.
       */
      const { data: beforeRows } = await supabase
        .from('progress')
        .select('subject, subtopic, mastery_points')
        .eq('user_id', userId)
        .in(
          'subtopic',
          touched.map((k) => k.split('|||')[1])
        )
      const before = new Map(
        (beforeRows || []).map((r) => [
          `${r.subject}|||${r.subtopic}`,
          Number(r.mastery_points) || 0,
        ])
      )

      // What each subtopic's questions are worth in all, which sets its
      // Mastered line (lib/progress.js masteryTarget): a subtopic with eight
      // questions cannot ask for the points of one with forty.
      const { data: bankRows } = await fetchAll(() =>
        supabase
          .from('questions')
          .select('id, subject, subtopic, difficulty')
          .eq('verified', true)
          .in('subject', [...new Set([...meta.values()].map((m) => m.subject))])
          .in('subtopic', touched.map((k) => k.split('|||')[1]))
      )
      const available = new Map()
      for (const q of bankRows || []) {
        const key = `${q.subject}|||${q.subtopic}`
        available.set(key, (available.get(key) || 0) + pointsForQuestion(q.difficulty))
      }

      // What each level rests on: every answer in the subtopic, and how many
      // of the latest ones were right (106-mastery-accuracy.sql). Read after
      // this attempt's responses went in, so they count. Wrong answers now
      // pull a level down here.
      const evidence = new Map()
      const bySubject = new Map()
      for (const m of meta.values()) {
        if (!bySubject.has(m.subject)) bySubject.set(m.subject, [])
        bySubject.get(m.subject).push(m.subtopic)
      }
      await Promise.all(
        [...bySubject].map(async ([subj, subs]) => {
          const { data } = await supabase.rpc('subtopic_accuracy', { p_subject: subj, p_subtopics: subs })
          for (const r of data || []) {
            evidence.set(`${subj}|||${r.subtopic}`, {
              answered: r.answered,
              recentCorrect: r.recent_correct,
              recentTotal: r.recent_total,
            })
          }
        })
      )

      const now = new Date().toISOString()
      const targets = new Map(touched.map((key) => [key, masteryTarget(available.get(key))]))
      const rows = touched.map((key) => {
        const m = meta.get(key)
        const points = +(totals.get(key) || 0).toFixed(2)
        const ev = evidence.get(key)
        const row = {
          user_id: userId,
          subject: m.subject,
          topic: m.topic || '',
          subtopic: m.subtopic,
          mastery_points: points,
          status: statusFromPoints(points, targets.get(key), ev || null),
          updated_at: now,
        }
        // Left off when the read failed (or before 106 is applied), so an
        // older database still takes the upsert.
        if (ev) {
          row.answered = ev.answered
          row.recent_correct = ev.recentCorrect
          row.recent_total = ev.recentTotal
        }
        if (gotSomethingRight.has(key)) row.last_correct_at = now
        return row
      })

      if (rows.length) {
        await supabase.from('progress').upsert(rows, {
          onConflict: 'user_id,subject,subtopic',
        })
      }

      earnedSummary = rows.map((r) => ({
        subtopic: r.subtopic,
        points: r.mastery_points,
        status: r.status,
        // The level points alone would give; differs when accuracy held it.
        earnedStatus: statusFromPoints(r.mastery_points, targets.get(`${r.subject}|||${r.subtopic}`)),
        answered: r.answered ?? null,
        recentCorrect: r.recent_correct ?? null,
        recentTotal: r.recent_total ?? null,
        target: targets.get(`${r.subject}|||${r.subtopic}`),
        gained: +(r.mastery_points - (before.get(`${r.subject}|||${r.subtopic}`) || 0)).toFixed(2),
      }))
    }

    if (mode === 'mistakes') {
      await Promise.all(
        graded.map((g) => {
          const row = mistakeRowsById[g.question.id]
          if (!row) return null

          // Wrong again puts it back to the start of the schedule.
          const reviewCount = g.correct ? (row.review_count || 0) + 1 : 0

          if (reviewCount >= REVIEWS_TO_CLEAR) {
            return supabase.from('mistakes').delete().eq('id', row.id)
          }

          const intervalDays = REVIEW_INTERVALS[Math.min(reviewCount, REVIEW_INTERVALS.length - 1)]
          return supabase
            .from('mistakes')
            .update({
              review_count: reviewCount,
              next_review_at: new Date(Date.now() + intervalDays * DAY_MS).toISOString(),
            })
            .eq('id', row.id)
        })
      )

      const cleared = graded.filter((g) => {
        const row = mistakeRowsById[g.question.id]
        return row && g.correct && (row.review_count || 0) + 1 >= REVIEWS_TO_CLEAR
      }).length
      if (cleared > 0) clearedFromBank = cleared
    } else {
      const wrong = graded.filter((g) => !g.correct)
      if (wrong.length) {
        await supabase.from('mistakes').upsert(
          wrong.map((g) => ({
            user_id: userId,
            question_id: g.question.id,
            attempt_id: attempt?.id || null,
            subject: g.question.subject,
            review_count: 0,
            next_review_at: new Date(Date.now() + DAY_MS).toISOString(),
          })),
          { onConflict: 'user_id,question_id' }
        )
      }
    }

    // How each subtopic did in this paper alone. Used for the one-line
    // verdict at the top: naming the subtopic is more use than the percentage.
    const bySubtopicMap = new Map()
    for (const g of graded) {
      const key = g.question.subtopic
      if (!bySubtopicMap.has(key)) bySubtopicMap.set(key, { subtopic: key, right: 0, total: 0 })
      const entry = bySubtopicMap.get(key)
      entry.total++
      if (g.correct) entry.right++
    }
    const bySubtopic = [...bySubtopicMap.values()].map((e) => ({
      ...e,
      accuracy: e.total ? e.right / e.total : 0,
    }))

    setResults({
      score,
      total,
      accuracy,
      bySubtopic,
      prediction,
      graded,
      totalMarks,
      elapsed,
      earned: earnedSummary,
      pointsWhy,
      clearedFromBank,
    })
    droppedRef.current = true
    clearOpenQuiz()
    setPhase(PHASE.results)
    setSubmitting(false)
  }, [userId, submitting, questions, currentIndex, secondsLeft, mode, subject, topic, subtopic, timed, mistakeRowsById, commitTime, supabase, clock, assisted])

  /**
   * Sit the ones you got wrong again, now.
   *
   * The old results page ended in two links out. The thing a student actually
   * wants at that moment is another go at the nine they missed, and making
   * them rebuild that paper by hand is why nobody did it.
   */
  const retryWrong = useCallback(() => {
    const missed = (results?.graded || []).filter((g) => !g.correct).map((g) => g.question)
    if (!missed.length) return
    droppedRef.current = false
    setQuestions(shuffle(missed))
    answersRef.current = {}
    setAnswers({})
    setRevealed({})
    setResults(null)
    setShowRight(false)
    questionTimesRef.current = {}
    lastSwitchRef.current = Date.now()
    setCurrentIndex(0)
    setWatch(0)
    setPaused(false)
    setPhase(PHASE.quiz)
  }, [results])

  finishRef.current = finishQuiz

  if (phase === PHASE.loading) return <SkeletonQuiz />

  if (phase === PHASE.empty) {
    return (
      <EmptyState
        title={mode === 'mistakes' ? 'Nothing to review' : 'Questions coming soon'}
        description={emptyMessage}
        action={
          <Link href={backHref} className="btn btn-solid control-md">
            Go back
          </Link>
        }
      />
    )
  }

  /* The brief. One thing to read, one thing to press. Everything that used to
     sit in a tinted box is now reference type under a hairline, which is how
     the landing page states a fact it does not want you to stop on. */
  if (phase === PHASE.predict) {
    const totalMinutes = timed
      ? minutes ||
        Math.round(questions.reduce((s, q) => s + (q.time_budget_seconds || 90), 0) / 60)
      : null
    const kind = paperDefinition
      ? paperDefinition.name
      : mode === 'mock'
        ? 'Timed mock'
        : mode === 'mistakes'
          ? 'Mistake review'
          : mode === 'custom'
            ? 'Custom test'
            : mode === 'topic'
              ? 'Topic test'
              : 'Mini-quiz'
    const eyebrow = subject && mode !== 'mistakes' ? `${kind} · ${subject}` : kind

    return (
      <QuizBrief
        eyebrow={eyebrow}
        title={
          paperDefinition
            ? paperDefinition.blurb
            : mode === 'mistakes'
              ? 'Your past mistakes'
              : mode === 'topic'
                ? topic
                : displaySubtopic(subtopic) || subject
        }
        questions={questions}
        timed={timed}
        totalMinutes={totalMinutes}
        sit={sit || (review === 'practice' ? 'practice' : timed ? 'exam' : null)}
        review={review}
        hintsAllowed={hintsAllowed}
        redemptionCount={redemptionIds.size}
        paperNote={
          paperDefinition && paperDefinition.minutes
            ? `The real ${paperDefinition.name} runs ${paperDefinition.minutes} minutes. This one is timed from the questions it actually contains.`
            : null
        }
        startLabel={timed ? 'Start timed mock' : sit === 'test' ? 'Start test' : 'Start quiz'}
        onStart={startQuiz}
        backHref={backHref}
      />
    )
  }

  if (phase === PHASE.quiz) {
    const q = questions[currentIndex]
    const options = q.options || []
    const selected = answers[q.id]
    // An empty box is not an answer. != null alone was true for '', so a
    // short-answer paper counted itself finished before anything was typed.
    const isAnswered = (question) =>
      answers[question.id] != null && String(answers[question.id]).trim() !== ''
    const answeredCount = questions.filter(isAnswered).length

    let paceBlock = null
    if (timed && secondsLeft != null) {
      const totalMarks = questions.reduce((s, x) => s + (x.marks || 1), 0)
      const requiredPace = totalMarks / (timeLimitRef.current / 60)
      const elapsedSec = timeLimitRef.current - secondsLeft
      const marksAnswered = questions
        .filter((x) => answers[x.id] != null)
        .reduce((s, x) => s + (x.marks || 1), 0)
      const actualPace = elapsedSec >= 30 ? marksAnswered / (elapsedSec / 60) : null
      const behind = actualPace != null && actualPace < requiredPace
      paceBlock = (
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <span
            className="text-[20px] font-semibold leading-none tracking-[-0.02em] tabular-nums"
            style={{ color: secondsLeft < 60 ? 'var(--status-weak)' : 'var(--text)' }}
          >
            {formatClock(secondsLeft)}
          </span>
          <span
            className="text-[12.5px] tabular-nums"
            style={{ color: behind ? 'var(--status-fading)' : 'var(--text-muted)' }}
          >
            {actualPace != null
              ? `${actualPace.toFixed(1)} marks/min · ${requiredPace.toFixed(1)} needed`
              : `${requiredPace.toFixed(1)} marks/min needed`}
            {behind ? ' · behind' : ''}
          </span>
        </div>
      )
    }

    if (!timed && sit === 'test') {
      const marksDone = questions.filter(isAnswered).reduce((n, x) => n + (x.marks || 1), 0)
      paceBlock = (
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <span className="flex items-baseline gap-2">
            <span className="text-[20px] font-semibold leading-none tracking-[-0.02em] tabular-nums">{formatClock(watch)}</span>
            <span className="text-[11.5px] font-medium" style={{ color: 'var(--text-faint)' }}>
              elapsed
            </span>
          </span>
          <span className="text-[12.5px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {marksDone ? `${formatClock(Math.round(watch / marksDone))} per mark so far` : 'Timing every question'}
          </span>
        </div>
      )
    }

    const clocked = timed || sit === 'test'
    const finishLabel = `Finish here and mark ${answeredCount === 1 ? 'the 1 question' : `the ${answeredCount} questions`} answered`

    /* Paused, or deciding whether to leave. The paper is off the screen while
       the clock is stopped, so a pause is not extra time to read ahead. */
    if (paused || leaving) {
      return (
        <div className="mx-auto max-w-xl py-6">
          <p className="mb-3 text-[10.5px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--text-faint)' }}>
            {paused ? 'Paused' : 'Leave this test?'}
          </p>
          <h2 className="text-[clamp(1.5rem,3vw,2rem)] font-semibold leading-[1.15] tracking-[-0.03em]">
            {paused
              ? timed
                ? `${formatClock(secondsLeft ?? 0)} left on the clock`
                : sit === 'test'
                  ? `${formatClock(watch)} so far`
                  : 'Take a break'
              : `You have answered ${answeredCount} of ${questions.length}`}
          </h2>
          <p className="mt-3 text-[14.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {paused
              ? 'The clock is stopped and the questions are hidden until you come back.'
              : 'Finish here to get your result for the questions you did. Either way, the time you spent counts toward your study time and streak.'}
          </p>
          <div className="mt-8 flex flex-col gap-2.5">
            {paused && (
              <button onClick={resumeQuiz} className="btn btn-solid control-lg">
                Resume
              </button>
            )}
            {answeredCount > 0 && (
              <button
                onClick={() => finishQuiz({ early: true })}
                disabled={submitting}
                className={`btn ${paused ? 'btn-quiet' : 'btn-solid'} control-lg flex items-center justify-center gap-2 disabled:opacity-40`}
              >
                {submitting ? <Spinner /> : null}
                {submitting ? 'Marking' : finishLabel}
              </button>
            )}
            {!paused && (
              <button onClick={resumeQuiz} className="btn btn-quiet control-lg">
                Keep going
              </button>
            )}
            <button onClick={leaveQuiz} className="btn btn-quiet control-lg" style={{ color: 'var(--text-muted)' }}>
              Leave without marking
            </button>
          </div>
        </div>
      )
    }

    return (
      <div>
        {/* Pause, finish early, leave. Pause only where there is a clock to stop. */}
        <div className="mb-4 flex flex-wrap items-center justify-end gap-1.5">
          {clocked && (
            <button onClick={pauseQuiz} className="btn btn-quiet control-sm" aria-label="Pause the test">
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <rect x="2.5" y="2" width="2.4" height="8" rx="0.8" fill="currentColor" />
                <rect x="7.1" y="2" width="2.4" height="8" rx="0.8" fill="currentColor" />
              </svg>
              Pause
            </button>
          )}
          {answeredCount > 0 && answeredCount < questions.length && (
            <button onClick={() => finishQuiz({ early: true })} disabled={submitting} className="btn btn-quiet control-sm disabled:opacity-40">
              Finish here
            </button>
          )}
          <button
            onClick={() => {
              commitTime(questions[currentIndex]?.id)
              lastSwitchRef.current = null
              setCalcOpen(false)
              setLeaving(true)
            }}
            className="btn btn-quiet control-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            Leave
          </button>
        </div>

        {/* Where you are, as a rail rather than a sentence. Every question is
            one segment: filled if it has an answer, brand if it is the one on
            screen, and each is a button so you can go back to the one you
            skipped without pressing Back eight times. */}
        <div className="mb-6">
          {paceBlock}
          <div className={`flex gap-1 ${paceBlock ? 'mt-4' : ''}`}>
            {questions.map((question, i) => (
              <button
                key={question.id}
                onClick={() => goTo(i)}
                aria-label={`Question ${i + 1}${isAnswered(question) ? ', answered' : ''}`}
                aria-current={i === currentIndex ? 'true' : undefined}
                className="h-1 flex-1 rounded-full transition-colors duration-150"
                style={{
                  background:
                    i === currentIndex
                      ? 'var(--brand)'
                      : isAnswered(question)
                        ? 'var(--text-faint)'
                        : 'var(--border-strong)',
                }}
              />
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between gap-4">
            <p className="text-[12.5px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
              Question {currentIndex + 1} of {questions.length}
            </p>
            <span className="text-[12.5px] tabular-nums" style={{ color: 'var(--text-faint)' }}>
              {q.marks || 1} mark{(q.marks || 1) !== 1 ? 's' : ''}
            </span>
          </div>
        </div>

        <QuestionStimulus text={q.stimulus} kind={q.stimulus_kind} subject={q.subject} />

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            {redemptionIds.has(q.id) && (
              <p
                className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em]"
                style={{ color: 'var(--brand)' }}
              >
                Redemption · you got this one wrong before
              </p>
            )}
            <div className="whitespace-pre-line text-[17px] font-medium leading-relaxed">
              <CodeText text={q.stem} subject={q.subject} />
            </div>
          </div>
          <QuestionMenu question={q} />
        </div>

        <QuestionFigure figure={q.figure} />

        {q.question_type === 'short_answer' ? (
          <div className="mt-6">
            <label className="t-overline" htmlFor="short-answer">
              Your answer
            </label>
            {/* A typed answer is marked when the student says it is finished
                (Done, or Enter), never because the box lost focus: clicking
                away to think, or to the calculator, used to mark whatever was
                half-typed. */}
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                ref={answerRef}
                id="short-answer"
                key={q.id}
                type="text"
                inputMode={q.answer_kind === 'numeric' ? 'decimal' : 'text'}
                autoComplete="off"
                value={selected ?? ''}
                onChange={(e) => selectAnswer(q.id, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || review !== 'practice') return
                  e.preventDefault()
                  revealOne(q, e.currentTarget.value)
                }}
                disabled={review === 'practice' && !!revealed[q.id]}
                placeholder={q.answer_kind === 'numeric' ? 'e.g. 9.81' : 'Type your answer'}
                className="input min-w-0 flex-1"
              />
              <SymbolKeys key={`keys-${q.id}`} target={answerRef} value={selected ?? ''} onChange={(v) => selectAnswer(q.id, v)} subject={q.subject} disabled={review === 'practice' && !!revealed[q.id]} />
              {review === 'practice' && !revealed[q.id] && (
                <button
                  type="button"
                  onClick={() => revealOne(q)}
                  disabled={selected == null || String(selected).trim() === ''}
                  className="btn btn-solid control-lg shrink-0 disabled:opacity-40"
                >
                  Done
                </button>
              )}
            </div>
            <p className="mt-2 text-[13px]" style={{ color: 'var(--text-faint)' }}>
              {q.answer_hint ||
                (q.answer_kind === 'numeric'
                  ? 'Units are optional, and close counts. Write the number.'
                  : 'Spelling is forgiving, but say the right thing.')}
            </p>
          </div>
        ) : (
          <div className="mt-6 flex flex-col gap-2">
            {options.map((opt) => {
              const isPicked = selected === opt.id
              const mark = revealed[q.id]
              const isAnswer = mark && opt.id === q.correct_answer
              const isWrongPick = mark && isPicked && !mark.correct
              const tone = isAnswer
                ? 'var(--status-proficient)'
                : isWrongPick
                  ? 'var(--status-weak)'
                  : null
              return (
                <button
                  key={opt.id}
                  onClick={() => selectAnswer(q.id, opt.id, { mark: true })}
                  disabled={!!mark}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3.5 text-left text-[14.5px] leading-relaxed transition-colors duration-150 disabled:cursor-default ${
                    mark && (isAnswer || isWrongPick) ? 'mark-pop' : ''
                  }`}
                  style={{
                    borderColor: tone || (isPicked ? 'var(--brand)' : 'var(--border-strong)'),
                    background: tone
                      ? `color-mix(in oklab, ${tone} 12%, transparent)`
                      : isPicked
                        ? 'var(--brand-tint)'
                        : 'transparent',
                    // Set rather than inherited: an author-less button falls
                    // back to the system `buttontext`, which follows
                    // color-scheme instead of the palette.
                    color: 'var(--text)',
                  }}
                >
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold"
                    style={{
                      borderColor: tone || (isPicked ? 'var(--brand)' : 'var(--border-strong)'),
                      color: tone || (isPicked ? 'var(--brand)' : 'var(--text-muted)'),
                    }}
                  >
                    {isAnswer ? (
                      <IconCheck width={11} height={11} />
                    ) : isWrongPick ? (
                      <IconClose width={11} height={11} />
                    ) : (
                      opt.id
                    )}
                  </span>
                  <span className="flex-1">
                    <MathText>{opt.text}</MathText>
                  </span>
                </button>
              )
            })}
          </div>
        )}

        {/* A hint is offered rather than shown. Reading it before trying is the
            fastest way to feel like you understood something you could not
            have done, so it costs a click and says so on the results.
            Help from Syllabi sits on the same line, to the right, in practice
            and test (not in an exam), rather than floating on a line of its own. */}
        {((q.hint && hintsAllowed) || ((sit === 'practice' || sit === 'test') && !(review === 'practice' && revealed[q.id]))) && (
          <div className="mt-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            {q.hint && hintsAllowed ? (
              hintsShown[q.id] ? (
                <p className="min-w-0 flex-1 basis-64 text-[13.5px] leading-relaxed" style={{ color: 'var(--text-body)' }}>
                  <span className="font-semibold">Hint. </span>
                  <MathText>{q.hint}</MathText>
                </p>
              ) : (
                <button
                  onClick={() => setHintsShown((h) => ({ ...h, [q.id]: true }))}
                  className="h-8 text-[13px] font-medium underline underline-offset-2"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Show a hint
                </button>
              )
            ) : (
              <span />
            )}
            {(sit === 'practice' || sit === 'test') && !(review === 'practice' && revealed[q.id]) && (
              <AskSyllabi
                subject={q.subject}
                topic={q.subtopic}
                context={`${q.subject} · ${q.subtopic || 'this question'}`}
                label={assisted[q.id] ? 'Ask Syllabi · no points' : 'Ask Syllabi'}
                className="ml-auto"
                text={`Help me think through this ${q.subject} question. Give me a nudge and ask me what I would do next, but do not just give me the answer.\n\n${String(q.stem || '').slice(0, 1500)}${Array.isArray(q.options) && q.options.length ? `\n\n${q.options.map((o) => `${o.id}) ${o.text}`).join('\n')}` : ''}`}
                quiz={{ stem: q.stem, options: q.options }}
                onOpen={() => setAssisted((a) => ({ ...a, [q.id]: true }))}
              />
            )}
          </div>
        )}

        {/* What you got, and why, right here rather than at the end. */}
        {review === 'practice' && revealed[q.id] && (
          <div
            className="mt-6 border-l-2 pl-4"
            style={{
              borderColor: revealed[q.id].correct
                ? 'var(--status-proficient)'
                : 'var(--status-weak)',
            }}
          >
            <p
              className="text-[13.5px] font-semibold"
              style={{
                color: revealed[q.id].correct
                  ? 'var(--status-proficient)'
                  : 'var(--status-weak)',
              }}
            >
              {revealed[q.id].correct ? 'Correct' : 'Not right'}
            </p>
            {!revealed[q.id].correct && feedbackFor(q, selected) && (
              <p className="mt-1.5 text-[13.5px] leading-relaxed" style={{ color: 'var(--text-body)' }}>
                <MathText>{feedbackFor(q, selected)}</MathText>
              </p>
            )}
            {q.explanation && (
              <p className="mt-1.5 text-[13.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                <MathText>{q.explanation}</MathText>
              </p>
            )}
            <MarkScheme question={q} />
            <div className="mt-4">
              <AskSyllabi
                subject={q.subject}
                topic={q.subtopic}
                context={`${q.subject} · ${q.subtopic || 'this question'}`}
                label={revealed[q.id].correct ? 'Go deeper with Syllabi' : 'Why was I wrong?'}
                send={!revealed[q.id].correct}
                text={askAbout(q, selected, revealed[q.id].correct)}
              />
            </div>
          </div>
        )}

        <div
          className="mt-10 flex items-center gap-3 border-t pt-6"
          style={{ borderColor: 'var(--border)' }}
        >
          <button
            onClick={() => goTo(currentIndex - 1)}
            disabled={currentIndex === 0}
            className="btn btn-quiet control-md disabled:opacity-40"
          >
            Back
          </button>
          <div className="flex-1" />
          {/* Said once, quietly, on the desktop where the keys exist. A
              shortcut nobody is told about is a shortcut nobody uses. */}
          <p
            className="hidden text-[11.5px] md:block"
            style={{ color: 'var(--text-faint)' }}
          >
            {q.options?.length ? '1–4 to answer · ' : ''}
            Enter for next
          </p>
          {currentIndex < questions.length - 1 ? (
            <button
              onClick={() => goTo(currentIndex + 1)}
              disabled={selected == null || String(selected).trim() === ''}
              className="btn btn-solid control-md disabled:opacity-40"
            >
              Next
            </button>
          ) : (
            <button
              onClick={finishQuiz}
              disabled={(!timed && answeredCount < questions.length) || submitting}
              className="btn btn-solid control-md flex items-center gap-2 disabled:opacity-40"
            >
              {submitting ? <Spinner /> : null}
              {submitting ? 'Submitting' : 'Finish'}
            </button>
          )}
        </div>

        {/* A button that looks like a button. It was a grey word in the
            header and nobody pressed it. */}
        {!calcOpen && (
          <button
            onClick={() => setCalcOpen(true)}
            className="elev-lg press fixed bottom-4 right-[124px] z-40 flex h-12 w-12 items-center justify-center rounded-full border"
            style={{
              borderColor: 'var(--border-strong)',
              background: 'var(--surface)',
              color: 'var(--text-body)',
            }}
            aria-label="Open calculator"
            title="Calculator"
          >
            <svg width="19" height="19" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <rect x="3" y="2" width="14" height="16" rx="2.5" stroke="currentColor" strokeWidth="1.4" />
              <rect x="5.8" y="4.6" width="8.4" height="3" rx="1" fill="currentColor" opacity="0.25" />
              <circle cx="7" cy="11" r="1.05" fill="currentColor" />
              <circle cx="10" cy="11" r="1.05" fill="currentColor" />
              <circle cx="13" cy="11" r="1.05" fill="currentColor" />
              <circle cx="7" cy="14.5" r="1.05" fill="currentColor" />
              <circle cx="10" cy="14.5" r="1.05" fill="currentColor" />
              <circle cx="13" cy="14.5" r="1.05" fill="currentColor" />
            </svg>
          </button>
        )}

        <Calculator open={calcOpen} onClose={() => setCalcOpen(false)} />
      </div>
    )
  }
  if (phase === PHASE.results && results) {
    const pct = Math.round(results.accuracy * 100)
    const overBudget = results.graded.filter(
      (g) => g.timeSpent > (g.question.time_budget_seconds || 90)
    )
    const wrong = results.graded.filter((g) => !g.correct)
    const right = results.graded.filter((g) => g.correct)
    const pointsEarned = (results.earned || []).reduce((sum, e) => sum + (e.gained || 0), 0)

    /**
     * One sentence, before any numbers are read.
     *
     * A results page that opens with a score and a table of twenty rows makes
     * a student work out what just happened. The app already knows: which
     * subtopic went worst, whether it was speed or knowledge, whether anything
     * was cleared. Say it, then show the evidence.
     */
    const worst = [...(results.bySubtopic || [])].sort((a, b) => a.accuracy - b.accuracy)[0]
    const verdict =
      pct >= 85
        ? 'Strong paper. Push the difficulty up next time.'
        : wrong.length === 0
          ? 'Everything right.'
          : worst && worst.total >= 2 && worst.accuracy < 0.5
            ? `Most of the damage was ${displaySubtopic(worst.subtopic)}.`
            : pct >= 60
              ? 'Solid, with gaps worth a second look.'
              : 'Worth redoing this one after reading the answers below.'

    const tiles = [
      ['Score', `${results.score}/${results.total}`],
      ['Accuracy', `${pct}%`],
      ['Points', pointsEarned ? `+${pointsEarned.toFixed(2)}` : '0'],
      timed || sit === 'test' ? ['Time', formatClock(results.elapsed)] : null,
    ].filter(Boolean)

    const QuestionRow = ({ g, expanded }) => (
      <li
        className="border-b py-4 last:border-b-0"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="flex items-start gap-3">
          <span
            className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border"
            style={{
              borderColor: g.correct ? 'var(--status-proficient)' : 'var(--status-weak)',
              color: g.correct ? 'var(--status-proficient)' : 'var(--status-weak)',
            }}
            aria-label={g.correct ? 'Correct' : 'Incorrect'}
          >
            {g.correct ? <IconCheck width={11} height={11} /> : <IconClose width={11} height={11} />}
          </span>

          <div className="min-w-0 flex-1">
            <p
              className={`text-[14.5px] leading-relaxed ${expanded ? '' : 'truncate'}`}
              style={{ color: expanded ? 'var(--text)' : 'var(--text-muted)' }}
            >
              <MathText>{g.question.stem}</MathText>
            </p>

            {expanded && (
              <>
                {!g.correct && feedbackFor(g.question, g.selected) && (
                  <p
                    className="mt-2 text-[13.5px] leading-relaxed"
                    style={{ color: 'var(--status-weak)' }}
                  >
                    <span className="font-semibold">
                      {g.question.question_type === 'short_answer'
                        ? `You wrote ${String(g.selected).slice(0, 40)}.`
                        : `You picked ${String(g.selected).toUpperCase()}.`}
                    </span>{' '}
                    <MathText>{feedbackFor(g.question, g.selected)}</MathText>
                  </p>
                )}
                {g.question.explanation && (
                  <p
                    className="mt-2 text-[13.5px] leading-relaxed"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <MathText>{g.question.explanation}</MathText>
                  </p>
                )}
                <MarkScheme question={g.question} />
                <div className="mt-3">
                  <AskSyllabi
                    size="xs"
                    subject={g.question.subject}
                    topic={g.question.subtopic}
                    context={`${g.question.subject} · ${g.question.subtopic || 'this question'}`}
                    label={g.correct ? 'Go deeper with Syllabi' : 'Why was I wrong?'}
                    text={askAbout(g.question, g.selected, g.correct)}
                  />
                </div>
              </>
            )}
          </div>

          <QuestionMenu question={g.question} />
        </div>
      </li>
    )

    /**
     * The ring, closing.
     *
     * This is the only moment the product has. Everything else is a student
     * doing work; this is the half second where the work turns into a number
     * that went up. It was a heading and a row of static figures, which is a
     * receipt. Now the score draws itself round, and anything that changed
     * level says so above the verdict.
     */
    /**
     * Only the levels worth announcing.
     *
     * Going from untested to Weak is a real move, and saying "is now weak"
     * under a five-out-of-five reads as an insult. The mastery bar below
     * already shows where it sits; this line is for the moments that are
     * genuinely worth looking up from the screen for.
     */
    const WORTH_SAYING = new Set(['confident', 'proficient', 'mastered'])
    const levelled = (results.earned || []).filter(
      (e) => e.gained > 0 && WORTH_SAYING.has(e.status)
    )
    const RING = 118
    const RING_STROKE = 11
    const ringR = (RING - RING_STROKE) / 2
    const ringC = 2 * Math.PI * ringR

    return (
      <div>
        <div className="mb-7 flex flex-wrap items-center gap-6">
          <div style={{ position: 'relative', width: RING, height: RING, flexShrink: 0 }}>
            <svg width={RING} height={RING} style={{ display: 'block' }} aria-hidden="true">
              <circle
                cx={RING / 2}
                cy={RING / 2}
                r={ringR}
                fill="none"
                stroke="var(--border-strong)"
                strokeWidth={RING_STROKE}
              />
              <circle
                cx={RING / 2}
                cy={RING / 2}
                r={ringR}
                fill="none"
                stroke={pct >= 60 ? 'var(--brand)' : 'var(--status-weak)'}
                strokeWidth={RING_STROKE}
                strokeLinecap="round"
                strokeDasharray={ringC}
                strokeDashoffset={ringLive ? ringC * (1 - results.accuracy) : ringC}
                transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
                style={{ transition: 'stroke-dashoffset 1100ms cubic-bezier(0.16,1,0.3,1) 120ms' }}
              />
            </svg>
            <div className="absolute inset-0 grid place-items-center text-center">
              <div>
                <p className="text-[24px] font-semibold leading-none tracking-[-0.03em] tabular-nums">
                  {results.score}/{results.total}
                </p>
                {pointsEarned > 0 && (
                  <p className="mt-1 text-[11.5px] font-medium" style={{ color: 'var(--brand)' }}>
                    +{pointsEarned.toFixed(2)}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <p
              className="mb-3 text-[10.5px] font-semibold uppercase tracking-[0.16em]"
              style={{ color: 'var(--text-faint)' }}
            >
              Result
            </p>
            {levelled.length > 0 && (
              <p className="mb-2 text-[13.5px] font-medium" style={{ color: 'var(--brand)' }}>
                {levelled.length === 1
                  ? `${displaySubtopic(levelled[0].subtopic)} is now ${(STATUS_LABELS[levelled[0].status] || '').toLowerCase()}.`
                  : `${levelled.length} subtopics moved up.`}
              </p>
            )}
            <h1 className="text-[clamp(1.6rem,3.6vw,2.2rem)] font-semibold leading-[1.12] tracking-[-0.03em]">
              {verdict}
            </h1>
          </div>
        </div>

        {/* The numbers, once, in a row. Not a column of sentences about them. */}
        <dl
          className="mt-7 flex flex-wrap gap-x-10 gap-y-4 border-y py-5"
          style={{ borderColor: 'var(--border)' }}
        >
          {tiles.map(([label, value]) => (
            <div key={label}>
              <dt className="text-[12px]" style={{ color: 'var(--text-faint)' }}>
                {label}
              </dt>
              <dd className="mt-1 text-[24px] font-semibold leading-none tracking-[-0.03em] tabular-nums">
                {typeof value === 'number' ? <CountUp value={value} /> : value}
              </dd>
            </div>
          ))}
        </dl>

        {/* Test mode: where the time went, question by question. */}
        {sit === 'test' && (() => {
          const rows = results.graded.map((g, i) => ({ n: i + 1, g, secs: Math.round(g.timeSpent || 0), marks: g.question.marks || 1 }))
          const total = rows.reduce((n, r) => n + r.secs, 0)
          const marks = rows.reduce((n, r) => n + r.marks, 0)
          const slowest = Math.max(1, ...rows.map((r) => r.secs))
          return (
            <section className="mt-8 rounded-[16px] border p-5" style={{ borderColor: 'var(--border-strong)', background: 'var(--surface)' }}>
              <div className="mb-4 flex flex-wrap gap-x-8 gap-y-2">
                {[
                  ['Per question', formatClock(Math.round(total / Math.max(1, rows.length)))],
                  ['Per mark', formatClock(Math.round(total / Math.max(1, marks)))],
                  ['Slowest', `Q${rows.find((r) => r.secs === slowest)?.n ?? 1} · ${formatClock(slowest)}`],
                ].map(([l, v]) => (
                  <div key={l}>
                    <p className="text-[11.5px]" style={{ color: 'var(--text-faint)' }}>
                      {l}
                    </p>
                    <p className="mt-0.5 text-[17px] font-semibold tabular-nums">{v}</p>
                  </div>
                ))}
              </div>
              <ul className="flex flex-col gap-1.5">
                {rows.map((r) => (
                  <li key={r.n} className="grid grid-cols-[2.25rem_minmax(0,1fr)_4.5rem_5.5rem] items-center gap-3 text-[12.5px]">
                    <span className="flex items-center gap-1.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      <span className="h-1.5 w-1.5 rounded-full" style={{ background: r.g.correct ? 'var(--status-proficient)' : 'var(--status-weak)' }} />Q{r.n}
                    </span>
                    <span className="h-2 overflow-hidden rounded-full" style={{ background: 'var(--surface-sunken)' }}>
                      <span className="block h-full rounded-full" style={{ width: `${(r.secs / slowest) * 100}%`, background: r.g.correct ? 'var(--brand)' : 'var(--status-weak)' }} />
                    </span>
                    <span className="text-right font-semibold tabular-nums">{formatClock(r.secs)}</span>
                    <span className="text-right tabular-nums" style={{ color: 'var(--text-faint)' }}>
                      {formatClock(Math.round(r.secs / r.marks))}/mark
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )
        })()}

        <StreakLine />

        {results.clearedFromBank > 0 && (
          <p className="mt-5 text-[14px]" style={{ color: 'var(--status-proficient)' }}>
            {results.clearedFromBank} redeemed. Three correct reviews and it is gone for good.
          </p>
        )}

        {/* What to do about it, while it is still in front of you. */}
        <div className="mt-8 flex flex-wrap items-center gap-3">
          {wrong.length > 0 && (
            <button onClick={retryWrong} className="btn btn-solid control-md">
              Redo the {wrong.length} you missed
            </button>
          )}
          {wrong.length > 0 && (
            <AskSyllabi
              subject={wrong[0].question.subject}
              context={`Quiz results · ${wrong.length} missed`}
              label="Go through them with Syllabi"
              send
              text={[
                `I just finished a ${wrong[0].question.subject || ''} quiz and got ${wrong.length} wrong. Go through them with me one at a time: explain my mistake, then give me a similar question.`,
                '',
                ...wrong.slice(0, 4).map((g, i) => {
                  const picked = (g.question.options || []).find((o) => o.id === g.selected)
                  return `${i + 1}. ${String(g.question.stem || '').slice(0, 260)}\nMy answer: ${picked ? picked.text : g.selected ?? '(none)'} · Correct: ${g.question.correct_answer}`.slice(0, 380)
                }),
              ].join('\n')}
            />
          )}
          <Link href={backHref} className="btn btn-quiet control-md">
            Done
          </Link>
          <Link
            href="/dashboard/mistakes"
            className="text-[13px] font-medium underline-offset-2 hover:underline"
            style={{ color: 'var(--text-muted)' }}
          >
            Redemption
          </Link>
        </div>

        {/* Where each subtopic now stands. The bar is the point; the arithmetic
            behind it is available to anyone who wants it and hidden from
            everyone who does not. */}
        {results.earned?.length > 0 && (
          <section className="mt-12">
            <h2 className="mb-2 text-[15px] font-semibold tracking-[-0.012em]">Mastery</h2>
            {results.pointsWhy && (
              <p className="mb-4 text-[12.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                {results.pointsWhy.paid.length
                  ? `+${pointsEarned.toFixed(2)} points: ${results.pointsWhy.paid
                      .map((r) => `${r.n} ${r.label} question${r.n === 1 ? '' : 's'} right × ${r.each}`)
                      .join(', ')}.`
                  : 'No new points this time.'}
                {results.pointsWhy.assisted > 0 &&
                  ` ${results.pointsWhy.assisted} right after asking Syllabi, which pay${results.pointsWhy.assisted === 1 ? 's' : ''} no points.`}
                {results.pointsWhy.repeats > 0 &&
                  ` ${results.pointsWhy.repeats} you had already got right before, which pay${results.pointsWhy.repeats === 1 ? 's' : ''} only once.`}
                {results.pointsWhy.wrong > 0 && ` Wrong answers pay nothing but count towards holding your level.`}
                {' '}Harder questions pay more: Low 0.5 up to Burning 1.5.
              </p>
            )}
            <ul className="stagger flex flex-col gap-4">
              {results.earned.map((e) => {
                const next = pointsToNextLevel(e.points, e.target)
                const held = e.earnedStatus && e.earnedStatus !== e.status && e.recentTotal > 0
                const conf = e.answered != null ? evidenceConfidence(e.answered).level : 'none'
                return (
                  <li key={e.subtopic}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate text-[14px]">
                        {displaySubtopic(e.subtopic)}
                      </span>
                      <span
                        className={`shrink-0 text-[12px] font-semibold ${STATUS_TEXT_COLORS[e.status]}`}
                      >
                        {STATUS_LABELS[e.status]}
                        {next ? (
                          <span className="font-normal" style={{ color: 'var(--text-faint)' }}>
                            {' '}
                            · {next.points} to {STATUS_LABELS[next.status]}
                          </span>
                        ) : null}
                      </span>
                    </div>
                    <div
                      className="mt-1.5 h-1 w-full overflow-hidden rounded-full"
                      style={{ background: 'var(--border-strong)' }}
                    >
                      <div
                        className={`bar-fill h-full rounded-full ${STATUS_COLORS[e.status]}`}
                        style={{ width: `${masteryFraction(e.points, e.target) * 100}%` }}
                      />
                    </div>
                    {(held || conf !== 'none') && (
                      <p className="mt-1.5 text-[12px]" style={{ color: 'var(--text-faint)' }}>
                        {held
                          ? `Held at ${STATUS_LABELS[e.status]}: ${e.recentCorrect} of your last ${e.recentTotal} right. Points alone would make it ${STATUS_LABELS[e.earnedStatus]}.`
                          : `${CONFIDENCE_LABELS[conf]}: based on ${e.answered} answer${e.answered === 1 ? '' : 's'}${e.recentTotal ? `, ${e.recentCorrect} of your last ${e.recentTotal} right` : ''}.`}
                      </p>
                    )}
                  </li>
                )
              })}
            </ul>

            <details className="mt-5">
              <summary
                className="cursor-pointer text-[12.5px]"
                style={{ color: 'var(--text-faint)' }}
              >
                How points work
              </summary>
              <p
                className="mt-2 text-[12.5px] leading-relaxed"
                style={{ color: 'var(--text-faint)' }}
              >
                A question pays by heat, from Low 0.5 up to Burning 1.5, and only when you get it
                right. Each question pays once, so the same easy one cannot be farmed.
                Mastered is {MASTERY_TARGET} points, or less for a subtopic with only a few
                questions: 80% of what its questions are worth, and never under 3.
              </p>
              <p
                className="mt-2 text-[12.5px] leading-relaxed"
                style={{ color: 'var(--text-faint)' }}
              >
                Wrong answers count too. Once you have {MIN_RECENT_FOR_CAP} or more answers in a
                subtopic, your last {RECENT_WINDOW} have to hold the level: Mastered needs{' '}
                {Math.round(ACCURACY_FLOORS.mastered * 100)}% of them right, Proficient{' '}
                {Math.round(ACCURACY_FLOORS.proficient * 100)}%, Developing{' '}
                {Math.round(ACCURACY_FLOORS.confident * 100)}%. Confidence says how many answers a
                level rests on: low under {MIN_RECENT_FOR_CAP}, high from {RECENT_WINDOW}.
              </p>
            </details>
          </section>
        )}

        {timed && (
          <section className="mt-12">
            <h2 className="mb-2 text-[15px] font-semibold tracking-[-0.012em]">Pacing</h2>
            <p className="text-[14px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {formatClock(results.elapsed)} of {formatClock(timeLimitRef.current)}.{' '}
              {overBudget.length > 0
                ? `${overBudget.length} question${overBudget.length !== 1 ? 's' : ''} ran over its exam time.`
                : 'Every question inside its exam time.'}
            </p>
          </section>
        )}

        {/* The wrong ones open, the right ones folded away. Nobody reads
            twenty explanations; everybody reads the ones they got wrong. */}
        {wrong.length > 0 && (
          <section className="mt-12">
            <h2 className="mb-1 text-[15px] font-semibold tracking-[-0.012em]">
              What went wrong ({wrong.length})
            </h2>
            <ul className="flex flex-col">
              {wrong.map((g) => (
                <QuestionRow key={g.question.id} g={g} expanded />
              ))}
            </ul>
          </section>
        )}

        {right.length > 0 && (
          <section className="mt-10">
            <button
              onClick={() => setShowRight((v) => !v)}
              aria-expanded={showRight}
              className="text-[15px] font-semibold tracking-[-0.012em]"
            >
              {showRight ? 'Hide' : 'Show'} the {right.length} you got right
            </button>
            {showRight && (
              <ul className="mt-3 flex flex-col">
                {right.map((g) => (
                  <QuestionRow key={g.question.id} g={g} expanded={false} />
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    )
  }

  return null
}
