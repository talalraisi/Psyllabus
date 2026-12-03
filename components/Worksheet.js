'use client'

import MathText from '@/components/MathText'
import CodeText from '@/components/CodeText'
import QuestionFigure from '@/components/QuestionFigure'
import QuestionStimulus from '@/components/QuestionStimulus'

/**
 * A printable worksheet (app/dashboard/worksheet): the questions with space
 * to answer, then the mark scheme on a page of its own. Always black on white,
 * whatever the app's theme, since it is meant for paper.
 */

export default function Sheet({ sheet, answers, print = false }) {
  const total = sheet.questions.reduce((n, q) => n + (q.marks || 1), 0)
  return (
    <div className={print ? 'ws-sheet ws-print' : 'ws-sheet'}>
      <header className="ws-head">
        <div>
          <h2 className="ws-title">{sheet.title}</h2>
          <p className="ws-sub">
            {sheet.subject} · {sheet.questions.length} questions · {total} marks
          </p>
        </div>
        <div className="ws-name">
          <span>Name ____________________</span>
          <span>Date ____________</span>
        </div>
      </header>

      <ol className="ws-list">
        {sheet.questions.map((q, i) => (
          <li key={q.id} className="ws-q">
            <div className="ws-q-top">
              <span className="ws-num">{i + 1}.</span>
              <div className="ws-body">
                <QuestionStimulus text={q.stimulus} kind={q.stimulus_kind} subject={q.subject} />
                <div className="whitespace-pre-line">
                  <CodeText text={q.stem} subject={q.subject} />
                </div>
                <QuestionFigure figure={q.figure} />
                {Array.isArray(q.options) && q.options.length > 0 ? (
                  <ul className="ws-options">
                    {q.options.map((o) => (
                      <li key={o.id}>
                        <span className="ws-letter">{o.id}</span>
                        <MathText>{o.text}</MathText>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="ws-lines" aria-hidden="true">
                    {Array.from({ length: Math.min(12, Math.max(2, (q.marks || 1) * 2)) }, (_, k) => (
                      <span key={k} />
                    ))}
                  </div>
                )}
              </div>
              <span className="ws-marks">[{q.marks || 1}]</span>
            </div>
          </li>
        ))}
      </ol>

      {answers && (
        <section className="ws-key">
          <h2 className="ws-title">Mark scheme</h2>
          <p className="ws-sub">{sheet.title}</p>
          <ol className="ws-key-list">
            {sheet.questions.map((q, i) => {
              const right = (q.options || []).find((o) => o.id === q.correct_answer)
              const points = Array.isArray(q.markscheme?.points) ? q.markscheme.points : []
              return (
                <li key={q.id} className="ws-q">
                  <span className="ws-num">{i + 1}.</span>
                  <div className="ws-body">
                    <p className="font-semibold">
                      {right ? (
                        <>
                          {right.id} <span className="font-normal">· <MathText>{right.text}</MathText></span>
                        </>
                      ) : (
                        <MathText>{String(q.correct_answer ?? (q.accepted_answers || [])[0] ?? '')}</MathText>
                      )}
                    </p>
                    {points.length > 0 && (
                      <ul className="ws-points">
                        {points.map((p, k) => (
                          <li key={k}>
                            <MathText>{p.point}</MathText>
                            {p.marks ? <span className="ws-pm"> [{p.marks}]</span> : null}
                          </li>
                        ))}
                      </ul>
                    )}
                    {q.markscheme?.guidance && (
                      <p className="ws-guidance">
                        <MathText>{q.markscheme.guidance}</MathText>
                      </p>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
        </section>
      )}
    </div>
  )
}

export const SHEET_CSS = `
.ws-paper { background: #fff; color: #111; }
.ws-sheet { padding: 36px 40px; font-size: 14.5px; line-height: 1.6; color: #111; background: #fff; --text: #111; --text-body: #222; --text-muted: #555; --text-faint: #777; --surface: #fff; --surface-sunken: #f3f3f3; --bg: #fff; --border: #ddd; --border-strong: #c8c8c8; }
.ws-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 16px; border-bottom: 1.5px solid #111; padding-bottom: 14px; margin-bottom: 22px; }
.ws-title { font-size: 21px; font-weight: 650; letter-spacing: -0.02em; line-height: 1.2; }
.ws-sub { margin-top: 4px; font-size: 12.5px; color: #555; }
.ws-name { display: flex; flex-direction: column; gap: 10px; font-size: 13px; color: #333; }
.ws-list, .ws-key-list { display: flex; flex-direction: column; gap: 22px; }
.ws-q { break-inside: avoid; }
.ws-q-top, .ws-key-list > li { display: flex; gap: 10px; }
.ws-num { width: 26px; flex-shrink: 0; font-weight: 650; }
.ws-body { min-width: 0; flex: 1; }
.ws-marks { flex-shrink: 0; font-size: 12.5px; color: #555; }
.ws-options { margin-top: 10px; display: flex; flex-direction: column; gap: 6px; }
.ws-options li { display: flex; gap: 10px; }
.ws-letter { width: 22px; height: 22px; flex-shrink: 0; border: 1.2px solid #444; border-radius: 999px; display: grid; place-items: center; font-size: 11.5px; font-weight: 650; }
.ws-lines { margin-top: 10px; display: flex; flex-direction: column; }
.ws-lines span { height: 30px; border-bottom: 1px solid #bbb; }
.ws-key { break-before: page; margin-top: 48px; padding-top: 28px; border-top: 1.5px dashed #bbb; }
.ws-key .ws-key-list { margin-top: 18px; gap: 14px; }
.ws-points { margin-top: 4px; padding-left: 16px; list-style: disc; font-size: 13.5px; }
.ws-pm { color: #555; }
.ws-guidance { margin-top: 4px; font-size: 12.5px; font-style: italic; color: #555; }
.ws-print { display: none; }
@media (max-width: 640px) { .ws-sheet { padding: 22px 18px; } }
@media print {
  @page { margin: 16mm 14mm; }
  body > *:not(.ws-print) { display: none !important; }
  body { background: #fff !important; }
  .ws-print { display: block !important; padding: 0; }
  .ws-key { margin-top: 0; padding-top: 0; border-top: 0; }
}
`
