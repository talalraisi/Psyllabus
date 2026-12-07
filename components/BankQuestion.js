'use client'

import { useState } from 'react'
import MathText from '@/components/MathText'
import CodeText from '@/components/CodeText'
import QuestionFigure from '@/components/QuestionFigure'
import QuestionStimulus from '@/components/QuestionStimulus'
import { AnswerLines } from '@/components/Worksheet'
import { IconCheck } from '@/components/Icons'
import { displaySubtopic } from '@/lib/progress'

/**
 * One question from the bank, to read and put on a worksheet or leave off
 * (the question bank, and choosing questions on the worksheet page). The
 * answer and markscheme are a click away.
 */
export default function BankQuestion({ q, picked, onPick, full }) {
  const [open, setOpen] = useState(false)
  const mcq = Array.isArray(q.options) && q.options.length > 0
  return (
    <li className="elev rounded-[14px] border p-5" style={{ borderColor: picked ? 'var(--brand)' : 'var(--border-strong)', background: 'var(--surface)' }}>
      <p className="text-[11.5px]" style={{ color: 'var(--text-faint)' }}>
        {q.topic} · {displaySubtopic(q.subtopic)} · {mcq ? 'Multiple choice' : 'Written'} · {q.marks || 1} mark{(q.marks || 1) === 1 ? '' : 's'}
      </p>
      <div className="mt-2.5">
        <QuestionStimulus text={q.stimulus} kind={q.stimulus_kind} subject={q.subject} />
        <div className="whitespace-pre-line text-[14.5px] leading-relaxed">
          <CodeText text={q.stem} subject={q.subject} />
        </div>
        <QuestionFigure figure={q.figure} />
        {mcq && (
          <ol className="mt-3 flex flex-col gap-1.5 text-[14px]">
            {q.options.map((o) => (
              <li key={o.id} className="flex gap-3">
                <span className="w-4 shrink-0 font-semibold">{o.id}.</span>
                <MathText>{o.text}</MathText>
              </li>
            ))}
          </ol>
        )}
      </div>

      {open && (
        <div className="mt-4 rounded-[10px] p-3.5 text-[13.5px] leading-relaxed" style={{ background: 'var(--surface-sunken)' }}>
          <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em]" style={{ color: 'var(--text-faint)' }}>
            Markscheme
          </p>
          <AnswerLines q={q} />
          {q.markscheme?.guidance && (
            <p className="mt-2 text-[12.5px] italic" style={{ color: 'var(--text-muted)' }}>
              <MathText>{q.markscheme.guidance}</MathText>
            </p>
          )}
          {q.explanation && (
            <div className="mt-2 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
              <MathText>{q.explanation}</MathText>
            </div>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={onPick} disabled={!picked && full} className={`btn control-sm gap-1.5 ${picked ? 'btn-solid' : 'btn-outline'} disabled:opacity-40`}>
          {picked && <IconCheck width={13} height={13} />}
          {picked ? 'On the worksheet' : 'Add to worksheet'}
        </button>
        <button type="button" onClick={() => setOpen((v) => !v)} className="btn btn-quiet control-sm">
          {open ? 'Hide answer' : 'Show answer'}
        </button>
      </div>
    </li>
  )
}
