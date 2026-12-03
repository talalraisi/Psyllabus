'use client'

import MathText from '@/components/MathText'
import CodeText from '@/components/CodeText'
import QuestionFigure from '@/components/QuestionFigure'
import QuestionStimulus from '@/components/QuestionStimulus'

/**
 * A printable worksheet laid out the way an exam paper is: a cover with the
 * name box and instructions, the questions in sections (multiple choice,
 * then written), dotted answer lines and marks in brackets, page numbers,
 * then a markscheme in the usual table (Question, Answers, Notes, Total, a
 * tick per mark). It carries Project Syllabus's name and says it is practice
 * material, never an official paper. Black on white whatever the app's
 * theme, since it is meant for paper.
 *
 * `controls(q, i)` adds on-screen buttons beside a question (swap, remove);
 * they never print.
 */

const isMcq = (q) => Array.isArray(q.options) && q.options.length > 0

/** What a question's answer is, as the markscheme gives it. */
export function AnswerLines({ q }) {
  const right = (q.options || []).find((o) => o.id === q.correct_answer)
  const points = Array.isArray(q.markscheme?.points) ? q.markscheme.points.filter((p) => p?.point) : []
  const ticks = (n) => ' ✔'.repeat(Math.max(1, Math.min(6, n || 1)))
  if (right) return <p className="ws-ms-line">{right.id}</p>
  if (!points.length) {
    return (
      <p className="ws-ms-line">
        <MathText>{String(q.correct_answer ?? (q.accepted_answers || [])[0] ?? '')}</MathText>
        <span className="ws-tick">{ticks(q.marks)}</span>
      </p>
    )
  }
  return (
    <ul className="ws-ms-points">
      {points.map((p, k) => (
        <li key={k}>
          <MathText>{p.point}</MathText>
          <span className="ws-tick">{ticks(p.marks)}</span>
        </li>
      ))}
    </ul>
  )
}

function Question({ q, n, controls }) {
  const lines = Math.min(14, Math.max(2, (q.marks || 1) * 2))
  return (
    <li className="ws-q">
      <div className="ws-q-row">
        <span className="ws-num">{n}.</span>
        <div className="ws-body">
          <QuestionStimulus text={q.stimulus} kind={q.stimulus_kind} subject={q.subject} />
          <div className="whitespace-pre-line">
            <CodeText text={q.stem} subject={q.subject} />
          </div>
          <QuestionFigure figure={q.figure} />
          {isMcq(q) ? (
            <ol className="ws-options">
              {q.options.map((o) => (
                <li key={o.id}>
                  <span className="ws-letter">{o.id}.</span>
                  <span>
                    <MathText>{o.text}</MathText>
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <div className="ws-lines ws-answer-box" aria-hidden="true">
              {Array.from({ length: lines }, (_, k) => (
                <span key={k} />
              ))}
            </div>
          )}
          <p className="ws-marks">[{q.marks || 1}]</p>
          {controls && <div className="ws-controls">{controls(q, n - 1)}</div>}
        </div>
      </div>
    </li>
  )
}

export default function Sheet({ sheet, answers, print = false, controls }) {
  const qs = sheet.questions
  const total = qs.reduce((n, q) => n + (q.marks || 1), 0)
  const minutes = Math.max(5, Math.ceil(qs.reduce((n, q) => n + (q.time_budget_seconds || 60 * (q.marks || 1)), 0) / 60 / 5) * 5)
  // Multiple choice first, as a paper puts its sections, numbered straight through.
  const mcq = qs.filter(isMcq)
  const written = qs.filter((q) => !isMcq(q))
  const sections = mcq.length && written.length
    ? [
        ['Section A', 'Multiple choice. Circle the letter of the best answer.', mcq],
        ['Section B', 'Answer all questions in the spaces provided.', written],
      ]
    : [[null, null, qs]]
  const ordered = sections.flatMap((s) => s[2])
  const number = new Map(ordered.map((q, i) => [q.id, i + 1]))

  const brand = (
    <div className="ws-brand">
      <span className="ws-brand-name">
        {/* eslint-disable-next-line @next/next/no-img-element -- printed, must load with the sheet */}
        <img src="/logo-mark.svg" alt="" className="ws-logo" />
        Project Syllabus
      </span>
      <span className="ws-brand-sub">Practice worksheet</span>
    </div>
  )
  const code = `PS–${String(sheet.subject || 'WS').replace(/[^A-Za-z]/g, '').slice(0, 5).toUpperCase()}${sheet.level ? `–${sheet.level === 'Higher level' ? 'HL' : 'SL'}` : ''}–WS`

  return (
    <div className={print ? 'ws-sheet ws-print' : 'ws-sheet'}>
      {/* The cover */}
      <section className="ws-cover">
        {brand}
        <div className="ws-cover-title">
          <p className="ws-subject">{sheet.subject}</p>
          {sheet.level && <p className="ws-level">{sheet.level}</p>}
          <p className="ws-paper-name">{sheet.title}</p>
          <p className="ws-time">{minutes} minutes</p>
        </div>

        <div className="ws-boxes">
          <div className="ws-box ws-box-wide">
            <span>Name</span>
          </div>
          <div className="ws-box">
            <span>Class</span>
          </div>
          <div className="ws-box">
            <span>Date</span>
          </div>
        </div>

        <div className="ws-instructions">
          <p className="ws-ins-head">Instructions to candidates</p>
          <ul>
            <li>Write your name in the box above.</li>
            <li>Do not start until you are told to.</li>
            <li>Answer all questions.</li>
            {mcq.length > 0 && <li>For each multiple-choice question, circle the letter of the best answer.</li>}
            {written.length > 0 && <li>Write your answers in the spaces provided, showing your working.</li>}
            <li>
              The maximum mark for this worksheet is <strong>[{total} marks]</strong>.
            </li>
          </ul>
        </div>

        <div className="ws-cover-foot">
          <div className="ws-foot-row">
            <span className="ws-code">{code}</span>
            <span>
              {qs.length} question{qs.length === 1 ? '' : 's'} · {total} marks
            </span>
          </div>
          <p>Made with Project Syllabus. Practice material, not an official IB examination paper.</p>
        </div>
      </section>

      {/* The questions */}
      <section className="ws-questions">
        {sections.map(([name, line, list]) => (
          <div key={name || 'all'} className="ws-section">
            {name && (
              <div className="ws-section-head">
                <p className="ws-section-name">{name}</p>
                <p className="ws-section-line">{line}</p>
              </div>
            )}
            <ol className="ws-list">
              {list.map((q) => (
                <Question key={q.id} q={q} n={number.get(q.id)} controls={controls} />
              ))}
            </ol>
          </div>
        ))}
        <p className="ws-end">End of worksheet</p>
      </section>

      {/* The markscheme, on pages of its own */}
      {answers && (
        <section className="ws-ms">
          {brand}
          <div className="ws-cover-title ws-ms-title">
            <p className="ws-subject">{sheet.subject}</p>
            {sheet.level && <p className="ws-level">{sheet.level}</p>}
            <p className="ws-paper-name">{sheet.title}</p>
            <p className="ws-ms-word">Markscheme</p>
          </div>
          <table className="ws-table">
            <thead>
              <tr>
                <th className="ws-c-q">Question</th>
                <th>Answers</th>
                <th className="ws-c-notes">Notes</th>
                <th className="ws-c-total">Total</th>
              </tr>
            </thead>
            <tbody>
              {ordered.map((q) => {
                const accepted = (q.accepted_answers || []).filter((a) => a && String(a) !== String(q.correct_answer)).slice(0, 4)
                return (
                  <tr key={q.id}>
                    <td className="ws-c-q">{number.get(q.id)}</td>
                    <td>
                      <AnswerLines q={q} />
                    </td>
                    <td className="ws-c-notes">
                      {q.markscheme?.guidance && <MathText>{q.markscheme.guidance}</MathText>}
                      {!q.markscheme?.guidance && accepted.length > 0 && <MathText>{`Accept ${accepted.join(' or ')}.`}</MathText>}
                    </td>
                    <td className="ws-c-total">{q.marks || 1}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  )
}

export const SHEET_CSS = `
.ws-paper { background: #fff; color: #000; }
.ws-sheet { --ws-green: #2e664f; --ws-tint: #e8f1ec; font-family: Arial, Helvetica, sans-serif; padding: 44px 48px; font-size: 14.5px; line-height: 1.55; color: #000; background: #fff; --text: #000; --text-body: #111; --text-muted: #444; --text-faint: #666; --surface: #fff; --surface-sunken: #f3f3f3; --bg: #fff; --border: #ccc; --border-strong: #999; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.ws-brand { display: flex; align-items: center; justify-content: space-between; border-top: 7px solid var(--ws-green); border-bottom: 1.5px solid var(--ws-green); padding: 10px 0; }
.ws-brand-name { display: inline-flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 700; color: var(--ws-green); letter-spacing: 0.01em; }
.ws-logo { height: 30px; width: auto; }
.ws-brand-sub { font-size: 12px; font-weight: 700; color: var(--ws-green); text-transform: uppercase; letter-spacing: 0.1em; }
.ws-cover-title { margin: 36px 0 30px; }
.ws-subject { font-size: 32px; font-weight: 700; letter-spacing: -0.01em; line-height: 1.15; }
.ws-level { margin-top: 2px; font-size: 20px; font-weight: 700; }
.ws-paper-name { margin-top: 14px; font-size: 17px; }
.ws-time { display: inline-block; margin-top: 18px; padding: 4px 12px; background: var(--ws-tint); border-left: 4px solid var(--ws-green); font-size: 14.5px; font-weight: 700; }
.ws-boxes { display: grid; grid-template-columns: 2.2fr 1fr 1fr; gap: 10px; }
.ws-box { border: 1.5px solid #000; height: 56px; padding: 4px 8px; font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; }
.ws-instructions { margin-top: 30px; border: 1.5px solid var(--ws-green); }
.ws-ins-head { padding: 7px 14px; background: var(--ws-green); color: #fff; font-size: 14.5px; font-weight: 700; }
.ws-instructions ul { margin: 0; padding: 12px 14px 14px 32px; list-style: disc; display: flex; flex-direction: column; gap: 6px; }
.ws-instructions li::marker { color: var(--ws-green); }
.ws-cover-foot { margin-top: 40px; padding-top: 10px; border-top: 1.5px solid var(--ws-green); font-size: 11px; color: #333; }
.ws-foot-row { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 4px; font-size: 12px; font-weight: 700; color: #000; }
.ws-code { letter-spacing: 0.06em; }
.ws-questions { margin-top: 48px; }
.ws-section + .ws-section { margin-top: 36px; }
.ws-section-head { border-left: 5px solid var(--ws-green); background: var(--ws-tint); padding: 8px 12px; margin-bottom: 22px; }
.ws-section-name { font-size: 17px; font-weight: 700; color: var(--ws-green); }
.ws-section-line { font-size: 13px; color: #222; }
.ws-list { display: flex; flex-direction: column; gap: 28px; }
.ws-q { break-inside: avoid; }
.ws-q-row { display: flex; gap: 10px; }
.ws-num { width: 30px; flex-shrink: 0; font-weight: 700; }
.ws-body { min-width: 0; flex: 1; }
.ws-options { margin-top: 10px; display: flex; flex-direction: column; gap: 7px; }
.ws-options li { display: flex; gap: 14px; }
.ws-letter { width: 18px; flex-shrink: 0; font-weight: 700; }
.ws-lines { margin-top: 10px; display: flex; flex-direction: column; }
.ws-answer-box { border: 1.3px solid #000; padding: 2px 14px 14px; }
.ws-lines span { height: 30px; border-bottom: 1.3px dotted #000; }
.ws-marks { margin-top: 4px; text-align: right; font-weight: 700; font-size: 13.5px; }
.ws-controls { margin-top: 6px; display: flex; gap: 8px; justify-content: flex-end; }
.ws-end { margin-top: 40px; text-align: center; font-size: 13px; font-weight: 700; letter-spacing: 0.04em; color: var(--ws-green); }
.ws-ms { margin-top: 56px; padding-top: 36px; border-top: 2px dashed #bbb; }
.ws-ms-title { margin: 26px 0 22px; }
.ws-ms-word { display: inline-block; margin-top: 14px; padding: 4px 12px; background: var(--ws-green); color: #fff; font-size: 20px; font-weight: 700; }
.ws-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
.ws-table th, .ws-table td { border: 1px solid #000; padding: 7px 9px; vertical-align: top; text-align: left; }
.ws-table th { background: var(--ws-green); color: #fff; font-weight: 700; border-color: var(--ws-green); }
.ws-table tbody tr:nth-child(even) td { background: #f6faf8; }
.ws-table tr { break-inside: avoid; }
.ws-c-q { width: 70px; text-align: center !important; font-weight: 700; }
.ws-c-notes { width: 28%; font-size: 12.5px; }
.ws-c-total { width: 54px; text-align: center !important; font-weight: 700; }
.ws-ms-points { display: flex; flex-direction: column; gap: 3px; }
.ws-tick { white-space: nowrap; font-weight: 700; color: var(--ws-green); }
.ws-print { display: none; }
@media (max-width: 640px) { .ws-sheet { padding: 24px 18px; } .ws-boxes { grid-template-columns: 1fr 1fr; } .ws-box-wide { grid-column: span 2; } }
@media print {
  @page { size: A4; margin: 18mm 16mm 18mm; @top-center { content: "– " counter(page) " –"; font: 10pt Arial, sans-serif; } @bottom-right { content: "Project Syllabus"; font: 8pt Arial, sans-serif; color: #2e664f; } }
  @page :first { @top-center { content: none; } }
  body > *:not(.ws-print) { display: none !important; }
  :root, html, body { background: #fff !important; background-color: #fff !important; color-scheme: light !important; }
  .ws-print { display: block !important; padding: 0; }
  .ws-cover { min-height: 245mm; display: flex; flex-direction: column; }
  .ws-cover-foot { margin-top: auto; }
  .ws-questions { break-before: page; margin-top: 0; }
  .ws-ms { break-before: page; margin-top: 0; padding-top: 0; border-top: 0; }
  .ws-controls { display: none !important; }
}
`
