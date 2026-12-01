'use client'

import { useEffect, useState } from 'react'
import MathText from '@/components/MathText'

/**
 * Everything a notebook makes, shown and used in place: a quiz you answer,
 * cards you flip, a lesson you step through, a study guide you can listen
 * to, and a mind map you open branch by branch. Citations ([2]) are chips
 * that name their source.
 */

/** A source number as a small chip, named on hover and opened on click. */
export function Cite({ n, sources, onCite }) {
  const s = sources?.find((x) => x.n === n)
  return (
    <button
      type="button"
      onClick={() => s && onCite?.(s.id)}
      title={s ? s.name : `Source ${n}`}
      className="mx-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 align-[1px] text-[10.5px] font-semibold tabular-nums transition-colors hover:brightness-110"
      style={{ background: 'var(--brand-tint)', color: 'var(--brand)' }}
    >
      {n}
    </button>
  )
}

/** One line: **bold**, $maths$ and [n] citations, built as elements so nothing becomes markup. */
export function Inline({ text, sources, onCite }) {
  return String(text || '')
    .split(/(\*\*[^*]+\*\*|\[\d{1,2}\])/g)
    .map((p, i) => {
      if (/^\[\d{1,2}\]$/.test(p)) return <Cite key={i} n={Number(p.slice(1, -1))} sources={sources} onCite={onCite} />
      if (p.startsWith('**') && p.endsWith('**') && p.length > 4)
        return (
          <strong key={i} className="font-semibold" style={{ color: 'var(--text)' }}>
            <MathText>{p.slice(2, -2)}</MathText>
          </strong>
        )
      return p ? <MathText key={i}>{p}</MathText> : null
    })
}

/** Paragraphs and lists. */
export function Rich({ text, sources, onCite, className = '' }) {
  const blocks = []
  let list = null
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trimEnd()
    const item = line.match(/^\s*(?:[-•*]|\d+[.)])\s+(.*)$/)
    if (item) {
      if (!list) blocks.push((list = { items: [] }))
      list.items.push(item[1])
      continue
    }
    list = null
    if (!line.trim()) blocks.push(null)
    else if (typeof blocks[blocks.length - 1] === 'string') blocks[blocks.length - 1] += ` ${line}`
    else blocks.push(line)
  }
  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      {blocks.filter((b) => b !== null).map((b, i) =>
        typeof b === 'string' ? (
          <p key={i}>
            <Inline text={b} sources={sources} onCite={onCite} />
          </p>
        ) : (
          <ul key={i} className="flex list-disc flex-col gap-1.5 pl-5 marker:text-[var(--text-faint)]">
            {b.items.map((t, j) => (
              <li key={j} className="pl-1">
                <Inline text={t} sources={sources} onCite={onCite} />
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  )
}

const card = { borderColor: 'var(--border-strong)', background: 'var(--surface)' }

function Choice({ option, picked, answer, onPick, done }) {
  const right = done && option === answer
  const wrong = done && picked === option && option !== answer
  return (
    <button
      type="button"
      disabled={done}
      onClick={() => onPick(option)}
      className="flex w-full items-start gap-3 rounded-[12px] border px-4 py-3 text-left text-[14px] transition-colors enabled:hover:bg-[var(--surface-sunken)]"
      style={{
        borderColor: right ? 'var(--brand)' : wrong ? 'var(--status-weak)' : 'var(--border-strong)',
        background: right ? 'var(--brand-tint)' : undefined,
      }}
    >
      <MathText>{option}</MathText>
    </button>
  )
}

/* ------------------------------------------------------------------ quiz */

export function QuizView({ item, onCite }) {
  const qs = item.content.questions || []
  const sources = item.content.sources
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState({})
  const [shown, setShown] = useState({})
  const [self, setSelf] = useState({})
  const finished = i >= qs.length

  const score = qs.reduce((n, q, k) => n + ((q.type === 'mcq' ? picked[k] === q.answer : self[k]) ? 1 : 0), 0)

  if (finished) {
    return (
      <div className="rounded-[16px] border p-6 text-center" style={card}>
        <p className="text-[12px] font-medium" style={{ color: 'var(--text-faint)' }}>
          Done
        </p>
        <p className="mt-2 text-[34px] font-semibold tabular-nums">
          {score} / {qs.length}
        </p>
        <p className="mt-1 text-[13.5px]" style={{ color: 'var(--text-muted)' }}>
          {score === qs.length ? 'Every one. Your notes are sinking in.' : 'The ones you missed are worth another look in your sources.'}
        </p>
        <button
          type="button"
          onClick={() => {
            setI(0)
            setPicked({})
            setShown({})
            setSelf({})
          }}
          className="btn btn-outline control-md mt-5"
        >
          Try again
        </button>
      </div>
    )
  }

  const q = qs[i]
  const done = q.type === 'mcq' ? picked[i] != null : self[i] != null
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3 text-[12px] tabular-nums" style={{ color: 'var(--text-faint)' }}>
        Question {i + 1} of {qs.length}
        <span className="h-1 flex-1 overflow-hidden rounded-full" style={{ background: 'var(--border-strong)' }}>
          <span className="block h-full rounded-full" style={{ width: `${(i / qs.length) * 100}%`, background: 'var(--brand)' }} />
        </span>
      </div>
      <p className="text-[16px] font-medium leading-relaxed">
        <MathText>{q.question}</MathText>
      </p>
      {q.type === 'mcq' ? (
        <div className="flex flex-col gap-2">
          {q.options.map((o) => (
            <Choice key={o} option={o} picked={picked[i]} answer={q.answer} done={done} onPick={(v) => setPicked((p) => ({ ...p, [i]: v }))} />
          ))}
        </div>
      ) : !shown[i] ? (
        <div className="flex flex-col gap-2">
          <textarea
            rows={3}
            placeholder="Write your answer, then check it"
            className="rounded-[12px] border px-4 py-3 text-[14px]"
            style={{ borderColor: 'var(--border-strong)', background: 'var(--bg)' }}
          />
          <button type="button" onClick={() => setShown((s) => ({ ...s, [i]: true }))} className="btn btn-outline control-md self-start">
            Check my answer
          </button>
        </div>
      ) : (
        <div className="rounded-[12px] border px-4 py-3 text-[14px]" style={{ borderColor: 'var(--brand)', background: 'var(--brand-tint)' }}>
          <p className="text-[11.5px] font-semibold" style={{ color: 'var(--text-faint)' }}>
            Model answer
          </p>
          <div className="mt-1">
            <Rich text={q.answer} />
          </div>
          {self[i] == null && (
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => setSelf((s) => ({ ...s, [i]: true }))} className="btn btn-solid control-sm">
                I got it
              </button>
              <button type="button" onClick={() => setSelf((s) => ({ ...s, [i]: false }))} className="btn btn-outline control-sm">
                Not quite
              </button>
            </div>
          )}
        </div>
      )}
      {done && (
        <div className="rounded-[12px] px-4 py-3 text-[13.5px] leading-relaxed" style={{ background: 'var(--surface-sunken)', color: 'var(--text-body)' }}>
          {q.explanation && <Inline text={q.explanation} />}
          {q.source && (
            <span className="ml-1" style={{ color: 'var(--text-faint)' }}>
              From <Cite n={q.source} sources={sources} onCite={onCite} />
            </span>
          )}
        </div>
      )}
      {done && (
        <button type="button" onClick={() => setI(i + 1)} className="btn btn-solid control-md self-end">
          {i + 1 === qs.length ? 'See my score' : 'Next'}
        </button>
      )}
    </div>
  )
}

/* ----------------------------------------------------------------- cards */

export function CardsView({ item, onAddToDeck }) {
  const cards = item.content.cards || []
  const [i, setI] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [state, setState] = useState(item.content.addedTo ? 'added' : 'idle')
  const c = cards[i]
  const go = (d) => {
    setFlipped(false)
    setI((k) => (k + d + cards.length) % cards.length)
  }
  return (
    <div className="flex flex-col gap-4">
      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        className="flex min-h-[220px] flex-col items-center justify-center rounded-[18px] border px-6 py-8 text-center transition-colors"
        style={{ ...card, background: flipped ? 'var(--brand-tint)' : 'var(--surface)' }}
      >
        <span className="text-[11px] font-semibold" style={{ color: 'var(--text-faint)' }}>
          {flipped ? 'Answer' : 'Question'} · tap to flip
        </span>
        <span className="mt-3 text-[17px] leading-relaxed">
          <MathText>{flipped ? c.back : c.front}</MathText>
        </span>
      </button>
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => go(-1)} className="btn btn-outline control-sm">
          Back
        </button>
        <span className="text-[12.5px] tabular-nums" style={{ color: 'var(--text-faint)' }}>
          {i + 1} / {cards.length}
        </span>
        <button type="button" onClick={() => go(1)} className="btn btn-outline control-sm">
          Next
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-[12px] px-4 py-3" style={{ background: 'var(--surface-sunken)' }}>
        <p className="min-w-0 flex-1 text-[13px]" style={{ color: 'var(--text-body)' }}>
          {state === 'added' ? 'These are in your flashcards, on the same review schedule as the rest.' : 'Add them to your flashcards and they come back when you are about to forget them.'}
        </p>
        {state !== 'added' && (
          <button
            type="button"
            disabled={state === 'busy'}
            onClick={async () => {
              setState('busy')
              setState((await onAddToDeck(item)) ? 'added' : 'idle')
            }}
            className="btn btn-solid control-sm"
          >
            {state === 'busy' ? 'Adding…' : `Add ${cards.length} to my flashcards`}
          </button>
        )}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- lesson */

export function LessonView({ item }) {
  const steps = item.content.steps || []
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState({})
  const s = steps[i]
  const answered = !s.check || picked[i] != null
  return (
    <div className="flex flex-col gap-5">
      <div className="flex gap-1.5" aria-label={`Step ${i + 1} of ${steps.length}`}>
        {steps.map((_, k) => (
          <span key={k} className="h-1 flex-1 rounded-full" style={{ background: k <= i ? 'var(--brand)' : 'var(--border-strong)' }} />
        ))}
      </div>
      <div>
        <p className="text-[11.5px] font-medium tabular-nums" style={{ color: 'var(--text-faint)' }}>
          Step {i + 1} of {steps.length}
        </p>
        <h3 className="mt-1 text-[19px] font-semibold tracking-[-0.015em]">{s.heading}</h3>
        <Rich text={s.body} className="mt-3 text-[14.5px] leading-relaxed" />
      </div>
      {s.check && (
        <div className="rounded-[14px] border p-4" style={card}>
          <p className="text-[11.5px] font-semibold" style={{ color: 'var(--text-faint)' }}>
            Quick check
          </p>
          <p className="mt-1.5 text-[14.5px] font-medium">
            <MathText>{s.check.question}</MathText>
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {s.check.options.map((o) => (
              <Choice key={o} option={o} picked={picked[i]} answer={s.check.answer} done={picked[i] != null} onPick={(v) => setPicked((p) => ({ ...p, [i]: v }))} />
            ))}
          </div>
          {picked[i] != null && (
            <p className="mt-3 text-[13.5px]" style={{ color: 'var(--text-body)' }}>
              {picked[i] === s.check.answer ? 'Right. ' : 'Not quite. '}
              <Inline text={s.check.why} />
            </p>
          )}
        </div>
      )}
      <div className="flex justify-between">
        <button type="button" disabled={i === 0} onClick={() => setI(i - 1)} className="btn btn-outline control-md disabled:opacity-40">
          Back
        </button>
        {i + 1 < steps.length ? (
          <button type="button" disabled={!answered} onClick={() => setI(i + 1)} className="btn btn-solid control-md disabled:opacity-40">
            Next step
          </button>
        ) : (
          <span className="self-center text-[13px] font-medium" style={{ color: 'var(--brand)' }}>
            {answered ? 'Lesson done' : ''}
          </span>
        )}
      </div>
    </div>
  )
}

/* ----------------------------------------------------------------- guide */

/** Read aloud by the browser's own voice: no cost, nothing sent anywhere. */
function useSpeech() {
  const [speaking, setSpeaking] = useState(false)
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window
  useEffect(() => () => supported && window.speechSynthesis.cancel(), [supported])
  const toggle = (text) => {
    if (!supported) return
    if (speaking) {
      window.speechSynthesis.cancel()
      setSpeaking(false)
      return
    }
    const u = new SpeechSynthesisUtterance(text.replace(/\$([^$]+)\$/g, '$1').replace(/\*\*/g, '').replace(/\[\d{1,2}\]/g, ''))
    u.rate = 1.02
    u.onend = () => setSpeaking(false)
    u.onerror = () => setSpeaking(false)
    window.speechSynthesis.speak(u)
    setSpeaking(true)
  }
  return { supported, speaking, toggle }
}

export function GuideView({ item, onCite }) {
  const { summary = [], terms = [], questions = [], sources } = item.content
  const [open, setOpen] = useState({})
  const speech = useSpeech()
  const spoken = [`${item.title}.`, ...summary, ...terms.map((t) => `${t.term}: ${t.definition}`)].join(' ')
  return (
    <div className="flex flex-col gap-7">
      {speech.supported && (
        <button type="button" onClick={() => speech.toggle(spoken)} className="btn btn-outline control-sm self-start">
          {speech.speaking ? 'Stop listening' : 'Listen to this guide'}
        </button>
      )}
      <section>
        <h3 className="text-[13px] font-semibold" style={{ color: 'var(--text-muted)' }}>
          In short
        </h3>
        <ul className="mt-2 flex list-disc flex-col gap-2 pl-5 text-[14.5px] leading-relaxed marker:text-[var(--brand)]">
          {summary.map((s, k) => (
            <li key={k} className="pl-1">
              <Inline text={s} sources={sources} onCite={onCite} />
            </li>
          ))}
        </ul>
      </section>
      {terms.length > 0 && (
        <section>
          <h3 className="text-[13px] font-semibold" style={{ color: 'var(--text-muted)' }}>
            Key terms
          </h3>
          <dl className="mt-2 flex flex-col">
            {terms.map((t, k) => (
              <div key={k} className="grid gap-1 border-b py-2.5 last:border-b-0 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-4" style={{ borderColor: 'var(--border)' }}>
                <dt className="text-[14px] font-semibold">
                  <MathText>{t.term}</MathText>
                </dt>
                <dd className="text-[14px]" style={{ color: 'var(--text-body)' }}>
                  <MathText>{t.definition}</MathText>
                  {t.source && <Cite n={t.source} sources={sources} onCite={onCite} />}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {questions.length > 0 && (
        <section>
          <h3 className="text-[13px] font-semibold" style={{ color: 'var(--text-muted)' }}>
            Could come up in the exam
          </h3>
          <ul className="mt-2 flex flex-col gap-2">
            {questions.map((q, k) => (
              <li key={k} className="rounded-[12px] border px-4 py-3" style={card}>
                <p className="text-[14px] font-medium">
                  <MathText>{q.question}</MathText>
                </p>
                {open[k] ? (
                  <div className="mt-2 text-[13.5px]" style={{ color: 'var(--text-body)' }}>
                    <Rich text={q.answer} />
                    {q.source && <Cite n={q.source} sources={sources} onCite={onCite} />}
                  </div>
                ) : (
                  <button type="button" onClick={() => setOpen((o) => ({ ...o, [k]: true }))} className="mt-2 text-[12.5px] font-medium text-[var(--brand)] hover:underline">
                    Show an answer
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------- map */

function Branch({ node, depth, colour }) {
  const [open, setOpen] = useState(depth < 1)
  const kids = node.children || []
  return (
    <li className="relative">
      <button
        type="button"
        onClick={() => kids.length && setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-[10px] border px-3 py-1.5 text-left text-[13.5px] transition-colors hover:bg-[var(--surface-sunken)]"
        style={{ borderColor: depth === 0 ? colour : 'var(--border-strong)', background: depth === 0 ? 'var(--surface)' : undefined, fontWeight: depth === 0 ? 600 : 400 }}
        aria-expanded={kids.length ? open : undefined}
      >
        {kids.length > 0 && (
          <span className="text-[11px] tabular-nums" style={{ color: colour }}>
            {open ? '−' : `+${kids.length}`}
          </span>
        )}
        <MathText>{node.label}</MathText>
      </button>
      {open && kids.length > 0 && (
        <ul className="ml-4 mt-1.5 flex flex-col gap-1.5 border-l pl-4" style={{ borderColor: colour }}>
          {kids.map((k, i) => (
            <Branch key={i} node={k} depth={depth + 1} colour={colour} />
          ))}
        </ul>
      )}
    </li>
  )
}

const BRANCH_COLOURS = ['var(--brand)', '#c2410c', '#2563eb', '#9333ea', '#0d9488', '#ca8a04', '#db2777', '#4b5563']

export function MapView({ item }) {
  const { centre, branches = [] } = item.content
  return (
    <div>
      <p className="mb-4 inline-flex rounded-full px-4 py-2 text-[15px] font-semibold" style={{ background: 'var(--brand-tint)', color: 'var(--brand)' }}>
        {centre}
      </p>
      <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {branches.map((b, i) => (
          <Branch key={i} node={b} depth={0} colour={BRANCH_COLOURS[i % BRANCH_COLOURS.length]} />
        ))}
      </ul>
    </div>
  )
}

export function ItemView(props) {
  const View = { quiz: QuizView, cards: CardsView, lesson: LessonView, guide: GuideView, map: MapView }[props.item.kind]
  return View ? <View {...props} /> : null
}
