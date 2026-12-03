'use client'

/**
 * A teacher's screens with sample data, without signing in. Not reachable in
 * production.
 *
 *   (none)     the teacher home
 *   ?sheet=1   a worksheet (print the page to see it as it prints)
 */

import { Suspense, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { notFound, useSearchParams } from 'next/navigation'
import TeacherHome from '@/components/TeacherHome'
import Sheet, { SHEET_CSS } from '@/components/Worksheet'

const ENABLED = process.env.NODE_ENV !== 'production'

const PROFILE = {
  id: 'preview',
  full_name: 'Sam Teacher',
  account_type: 'teacher',
  curriculum: 'IB',
  plan: 'premium',
  subjects: ['Biology HL', 'Chemistry HL', 'Theory of Knowledge', 'Extended Essay'],
  undecided_levels: ['Biology HL', 'Chemistry HL'],
}

const SHEET = {
  title: 'Worksheet: Cell biology',
  level: 'Higher level',
  subject: 'Biology',
  questions: [
    {
      id: 'a',
      subject: 'Biology HL',
      question_type: 'mcq',
      marks: 1,
      stem: 'Which structure is found in both prokaryotic and eukaryotic cells?',
      options: [
        { id: 'A', text: 'Nucleus' },
        { id: 'B', text: '70S ribosomes' },
        { id: 'C', text: 'Mitochondria' },
        { id: 'D', text: 'Endoplasmic reticulum' },
      ],
      correct_answer: 'B',
    },
    {
      id: 'b',
      subject: 'Biology HL',
      question_type: 'short_answer',
      marks: 3,
      stem: 'A cell is 40 µm across in a drawing magnified ×800. Calculate its actual size, showing your working.',
      correct_answer: '0.05 µm',
      markscheme: {
        points: [
          { marks: 1, point: 'Uses actual size = image size ÷ magnification' },
          { marks: 1, point: 'Substitutes 40 ÷ 800' },
          { marks: 1, point: '0.05 µm with unit' },
        ],
        guidance: 'Accept 5 × 10⁻² µm.',
      },
    },
    {
      id: 'c',
      subject: 'Biology HL',
      question_type: 'short_answer',
      marks: 2,
      stem: 'Outline one reason cells are limited in size.',
      correct_answer: 'Surface area to volume ratio falls as a cell grows',
      markscheme: {
        points: [
          { marks: 1, point: 'Surface area to volume ratio decreases as size increases' },
          { marks: 1, point: 'So exchange across the membrane cannot meet the needs of the volume' },
        ],
      },
    },
  ],
}

const noop = () => () => {}

function Preview() {
  const params = useSearchParams()
  const client = useSyncExternalStore(noop, () => true, () => false)
  if (params.get('sheet')) {
    return (
      <main className="min-h-screen px-4 py-10" style={{ background: 'var(--bg)' }}>
        <style>{SHEET_CSS}</style>
        <div className="ws-paper mx-auto max-w-3xl rounded-[14px] border" style={{ borderColor: 'var(--border-strong)' }}>
          <Sheet sheet={SHEET} answers />
        </div>
        {client && createPortal(<Sheet sheet={SHEET} answers print />, document.body)}
      </main>
    )
  }
  return <TeacherHome profile={PROFILE} />
}

export default function TeacherPreview() {
  if (!ENABLED) notFound()
  return (
    <Suspense>
      <Preview />
    </Suspense>
  )
}
