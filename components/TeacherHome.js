'use client'

import Link from 'next/link'
import DashboardLayout from '@/components/DashboardLayout'
import SyllabiMark from '@/components/SyllabiMark'
import { Page, PageHeader, Section } from '@/components/PageShell'
import { IconArrowRight, IconTest } from '@/components/Icons'
import { isSubjectLocked, hasAllSubjects } from '@/lib/access'
import { shownName } from '@/lib/course-levels'
import { getSlugForSubject } from '@/lib/subject-map'
import { IB_CORE_SUBJECTS } from '@/lib/ib-points'

/**
 * A teacher's home. Teachers use Psyllabus for their own teaching: the
 * syllabus laid out, worksheets printed from the question bank, notebooks
 * from their own material, and Syllabi to plan with. There are no students
 * here and nobody's results; that is deliberate (lib/account.js).
 */

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

const ICONS = {
  sheet: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M8.5 12.5h7M8.5 16h5" />
    </>
  ),
  notebook: (
    <>
      <path d="M6 3.5h11a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6z" />
      <path d="M6 3.5v17M9.5 8h6M9.5 11.5h4" />
    </>
  ),
  bank: (
    <>
      <rect x="4" y="9" width="16" height="11" rx="2" />
      <path d="M6.5 6h11M9 3h6" />
    </>
  ),
  paper: (
    <>
      <path d="M7 3.5h10v17H7z" />
      <path d="M10 8h4M10 11.5h4M10 15h2.5" />
    </>
  ),
}

const Icon = ({ name }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {ICONS[name]}
  </svg>
)

export default function TeacherHome({ profile }) {
  const name = (profile?.full_name || '').trim().split(/\s+/)[0] || 'there'
  const subjects = (profile?.subjects || []).filter((s) => !IB_CORE_SUBJECTS.includes(s))

  const tools = [
    {
      href: '/dashboard/worksheet',
      icon: <Icon name="sheet" />,
      title: 'Make a worksheet',
      line: 'Laid out like an exam paper: cover, instructions, answer lines and the markscheme at the back. Ready to print.',
    },
    {
      href: '/dashboard/questions',
      icon: <Icon name="bank" />,
      title: 'Question bank',
      line: 'Every checked question with its answer and markscheme. Search, filter and hand-pick a worksheet.',
    },
    {
      href: '/dashboard/syllabi',
      icon: <SyllabiMark size={20} />,
      title: 'Plan with Syllabi',
      line: 'Lesson plans, explanations pitched at your class, practice questions, or a second read of a piece of student work.',
    },
    {
      href: '/dashboard/notebooks',
      icon: <Icon name="notebook" />,
      title: 'Notebooks',
      line: 'Add your slides, notes or a YouTube lesson and turn them into quizzes, flashcards and study guides.',
    },
    {
      href: '/dashboard/papers',
      icon: <Icon name="paper" />,
      title: 'Exam papers',
      line: 'Practice papers in the exam format, to sit yourself or use as a model.',
    },
    {
      href: '/dashboard/test',
      icon: <IconTest width={20} height={20} />,
      title: 'Try the questions',
      line: 'Sit a quick test the way your students would and see the feedback they get.',
    },
  ]

  return (
    <DashboardLayout profile={profile}>
      <Page width="wide">
        <PageHeader
          title={`${greeting()}, ${name}`}
          subtitle={subjects.length ? `Teaching ${subjects.map((s) => shownName(s, profile)).join(', ')}` : 'Your teaching space'}
          friends={false}
        />

        <section className="mb-12">
          <p className="mb-4 text-[10.5px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--text-faint)' }}>
            For your lessons
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tools.map((t, i) => (
              <Link
                key={t.href}
                href={t.href}
                className={`elev lift group flex flex-col rounded-[14px] border p-5 ${i === 0 ? 'sm:col-span-2 lg:col-span-1' : ''}`}
                style={i === 0 ? { borderColor: 'var(--brand)', background: 'var(--brand-tint)' } : { borderColor: 'var(--border-strong)', background: 'var(--surface)' }}
              >
                <span className="grid h-10 w-10 place-items-center rounded-[11px]" style={{ background: i === 0 ? 'var(--surface)' : 'var(--brand-tint)', color: 'var(--brand)' }}>
                  {t.icon}
                </span>
                <span className="mt-4 flex items-center gap-1.5 text-[15px] font-semibold">
                  {t.title}
                  <IconArrowRight width={14} height={14} className="text-[var(--brand)] transition-transform group-hover:translate-x-0.5" />
                </span>
                <span className="mt-1.5 text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {t.line}
                </span>
              </Link>
            ))}
          </div>
        </section>

        <Section
          title="Your subjects"
          action={
            <Link href="/onboarding?edit=subjects" className="text-[13px] font-medium text-[var(--text-muted)] hover:text-[var(--text)] hover:underline">
              Change subjects
            </Link>
          }
        >
          <ul className="flex flex-col">
            {subjects.map((subject) => {
              const locked = isSubjectLocked(subject, profile)
              return (
                <li key={subject} className="border-b last:border-b-0" style={{ borderColor: 'var(--border)' }}>
                  <Link
                    href={locked ? '/dashboard/profile#unlock' : `/dashboard/syllabus/${getSlugForSubject(subject)}`}
                    className="flex min-w-0 items-center gap-4 rounded-[10px] px-2 py-3 transition-colors duration-150 hover:bg-[var(--surface-sunken)]"
                  >
                    <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium" style={{ color: locked ? 'var(--text-faint)' : 'var(--text)' }}>
                      {shownName(subject, profile)}
                    </span>
                    <span className="shrink-0 text-[12px]" style={{ color: locked ? 'var(--text-faint)' : 'var(--brand)' }}>
                      {locked ? 'locked' : 'Syllabus'}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
          {!hasAllSubjects(profile) && subjects.length > 1 && (
            <Link href="/dashboard/profile#unlock" className="mt-5 block border-l-2 pl-4 text-[13.5px]" style={{ borderColor: 'var(--brand)', color: 'var(--text-body)' }}>
              Have a code? Unlock every subject.
            </Link>
          )}
        </Section>

        <p className="mt-10 max-w-xl text-[12.5px] leading-relaxed" style={{ color: 'var(--text-faint)' }}>
          A teacher account is just for you. It is not linked to any student, and no student&rsquo;s results are ever shared with it.
        </p>
      </Page>
    </DashboardLayout>
  )
}
