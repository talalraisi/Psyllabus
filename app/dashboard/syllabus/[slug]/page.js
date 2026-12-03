'use client'

import { useState, useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase'
import { getCurrentUser } from '@/lib/auth'
import { getSyllabus, getProfile } from '@/lib/cache'
import DashboardLayout from '@/components/DashboardLayout'
import NotesDrawer from '@/components/NotesDrawer'
import PaperPicker from '@/components/PaperPicker'
import { Page, PageHeader, EmptyState } from '@/components/PageShell'
import { startLoading, stopLoading } from '@/components/LoadingBar'
import { IconArrowLeft, IconChevronRight } from '@/components/Icons'
import { resolveSubjectFromSlug } from '@/lib/subject-map'
import { isSubjectLocked, hasAllSubjects } from '@/lib/access'
import {
  STATUS_COLORS,
  STATUS_LABELS,
  displaySubtopic,
  STATUS_TEXT_COLORS,
  buildProgressMap,
  computeCompletionPercent,
  progressKey,
  groupByTopic,
  groupByUnit,
  sortTopics,
  evidenceConfidence,
  evidenceSentence,
  CONFIDENCE_LABELS,
} from '@/lib/progress'
import { getSubtopicCounts, subtopicCountLabel, COVERAGE_TONE } from '@/lib/coverage'
import { buildProgressDetailMap, effectiveStatus, isDecayed, daysSince, daysOfFadeLeft, dropsTo } from '@/lib/decay'
import { shownName, undecidedLevels } from '@/lib/course-levels'

export default function SyllabusPage() {
  const { slug } = useParams()
  const router = useRouter()
  const supabase = createClient()
  const [profile, setProfile] = useState(null)
  const [subjectName, setSubjectName] = useState('')
  const [syllabusData, setSyllabusData] = useState([])
  const [progress, setProgress] = useState({})
  const [loading, setLoading] = useState(true)

  // The top bar runs for as long as this page is fetching, not just while the
  // route is in flight. A page that has arrived but has no data yet is the
  // part that feels broken.
  useEffect(() => {
    if (!loading) return
    startLoading()
    return () => stopLoading()
  }, [loading])
  const [expandedTopics, setExpandedTopics] = useState({})
  const [progressDetail, setProgressDetail] = useState({})
  const [hasQuestions, setHasQuestions] = useState(false)
  // "subject::subtopic" → verified questions, so each row can say how much is
  // behind it. null until loaded, or if the count could not be read.
  const [counts, setCounts] = useState(null)
  // subtopic → lesson id, for the subtopics that have a lesson.
  const [lessonIds, setLessonIds] = useState({})
  const [drawerItem, setDrawerItem] = useState(null)
  const [papersOpen, setPapersOpen] = useState(false)

  useEffect(() => {
    async function loadData() {
      const user = await getCurrentUser(supabase)
      if (!user) {
        router.push('/login')
        return
      }

      const profileData = await getProfile(supabase, user.id, { onFresh: setProfile })

      if (!profileData) {
        router.push('/onboarding')
        return
      }

      setProfile(profileData)

      // Resolved against this student's own subjects, so it works for every
      // curriculum rather than only the ones in the IB map.
      const resolved = resolveSubjectFromSlug(slug, profileData.subjects || [])

      if (!resolved) {
        router.push('/dashboard')
        return
      }

      // Free accounts may open one subject; the DP core is always available.
      if (isSubjectLocked(resolved, profileData)) {
        router.push('/dashboard/profile#unlock')
        return
      }

      setSubjectName(resolved)

      const [syllabus, { data: userProgress }, { count: questionCount }, { data: lessonRows }, subtopicCounts] =
        await Promise.all([
          getSyllabus(supabase, [resolved]),
          supabase
            .from('progress')
            .select('*')
            .eq('user_id', user.id)
            .eq('subject', resolved),
          supabase
            .from('questions')
            .select('id', { count: 'exact', head: true })
            .eq('subject', resolved)
            .eq('verified', true),
          // Only the checked ones are readable, so a subtopic without a
          // finished lesson simply has no button.
          supabase.from('lessons').select('id, subtopic').eq('subject', resolved),
          getSubtopicCounts(supabase, resolved),
        ])

      const progressMap = buildProgressMap(userProgress)
      setSyllabusData(syllabus || [])
      setProgress(progressMap)
      setProgressDetail(buildProgressDetailMap(userProgress))
      setHasQuestions((questionCount || 0) > 0)
      setCounts(subtopicCounts)
      setLessonIds(Object.fromEntries((lessonRows || []).map((l) => [l.subtopic, l.id])))

      // Everything starts closed. A syllabus is 40 to 300 subtopics, and
      // dropping all of them on the page at once means scrolling past nine
      // topics to reach the one you actually came for.
      setExpandedTopics({})
      setLoading(false)
    }
    loadData()
  }, [slug, router, supabase])

  const toggleTopic = (topic) => {
    setExpandedTopics((prev) => ({ ...prev, [topic]: !prev[topic] }))
  }

  const setAllTopics = (open) => {
    const topics = [...new Set(syllabusData.map((item) => item.topic))]
    setExpandedTopics(open ? Object.fromEntries(topics.map((t) => [t, true])) : {})
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center">
        <p className="text-sm text-[var(--text-muted)]">Loading syllabus…</p>
      </div>
    )
  }

  const groupedByTopic = groupByTopic(syllabusData)
  const effectiveMap = Object.fromEntries(
    Object.entries(progressDetail).map(([key, d]) => [
      key,
      effectiveStatus(d.status, d.updatedAt),
    ])
  )
  const completion = computeCompletionPercent(syllabusData, effectiveMap, subjectName)
  const topicCount = new Set(syllabusData.map((i) => i.topic)).size
  const unitCount = new Set(syllabusData.map((i) => i.unit).filter(Boolean)).size
  const anyOpen = Object.values(expandedTopics).some(Boolean)
  const slugPath = `/dashboard/syllabus/${slug}`

  return (
    <DashboardLayout profile={profile}>
      <Page width="default">
        <button
          onClick={() => router.push('/dashboard/subjects')}
          className="mb-8 inline-flex items-center gap-1.5 text-[13px] font-medium transition-colors duration-150 hover:text-[var(--text)]"
          style={{ color: 'var(--text-muted)' }}
        >
          <IconArrowLeft width={13} height={13} />
          My Subjects
        </button>

        <PageHeader
          eyebrow="Syllabus"
          title={shownName(subjectName, profile)}
          subtitle={
            (unitCount
              ? `${topicCount} topic${topicCount !== 1 ? 's' : ''} · ${unitCount} unit${unitCount !== 1 ? 's' : ''} · ${syllabusData.length} subtopic${syllabusData.length !== 1 ? 's' : ''}`
              : `${topicCount} topic${topicCount !== 1 ? 's' : ''} · ${syllabusData.length} subtopic${syllabusData.length !== 1 ? 's' : ''}`) +
            (undecidedLevels(profile).includes(subjectName) ? ' · the whole course, SL and HL, with the HL-only parts marked' : '')
          }
          action={
            <div className="flex items-center gap-2">
              {syllabusData.length > 0 && (
                <button onClick={() => setAllTopics(!anyOpen)} className="btn btn-quiet control-sm">
                  {anyOpen ? 'Collapse all' : 'Expand all'}
                </button>
              )}
              {hasQuestions && (
                <button onClick={() => setPapersOpen(true)} className="btn btn-outline control-sm">
                  Exam papers
                </button>
              )}
            </div>
          }
        />

        {/* Mastery, stated once and large, rather than as a pill beside the
            title where it competed with the subject name. */}
        <div className="mb-12 border-t pt-6" style={{ borderColor: 'var(--border)' }}>
          <div className="flex items-baseline justify-between gap-4">
            <span
              className="text-[30px] font-semibold leading-none tracking-[-0.028em] tabular-nums"
              style={{ color: 'var(--brand)' }}
            >
              {completion}%
            </span>
            <span className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
              mastered
            </span>
          </div>
          <div
            className="mt-4 h-1 w-full overflow-hidden rounded-full"
            style={{ background: 'var(--border-strong)' }}
          >
            <div
              className="h-full rounded-full transition-[width] duration-500 ease-out"
              style={{ width: `${completion}%`, background: 'var(--brand)' }}
            />
          </div>
        </div>

        {syllabusData.length === 0 ? (
          <EmptyState
            title="Syllabus coming soon"
            description="We are still preparing the content for this subject. Check back soon."
          />
        ) : (
          <div className="stagger flex flex-col">
            {sortTopics(Object.entries(groupedByTopic)).map(([topic, subtopics]) => {
              const topicMastered = subtopics.filter(
                (s) => progress[progressKey(subjectName, s.subtopic)] === 'mastered'
              ).length
              const covered = counts
                ? subtopics.filter((s) => counts.get(progressKey(subjectName, s.subtopic))).length
                : null
              const expanded = !!expandedTopics[topic]
              const topicUnits = new Set(subtopics.map((s) => s.unit).filter(Boolean)).size

              return (
                <section
                  key={topic}
                  className="border-t last:border-b"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center gap-4 py-4">
                    <button
                      onClick={() => toggleTopic(topic)}
                      aria-expanded={expanded}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <IconChevronRight
                        width={13}
                        height={13}
                        className={`shrink-0 transition-transform duration-150 ${expanded ? 'rotate-90' : ''}`}
                        style={{ color: 'var(--text-faint)' }}
                      />
                      <span className="min-w-0">
                        <span className="block text-[14.5px] font-medium">{topic}</span>
                        <span className="mt-0.5 block text-[12px]" style={{ color: 'var(--text-faint)' }}>
                          {topicUnits ? `${topicUnits} unit${topicUnits !== 1 ? 's' : ''} · ` : ''}
                          {subtopics.length} subtopic{subtopics.length !== 1 ? 's' : ''} ·{' '}
                          {topicMastered} mastered
                          {covered != null && (
                            <>
                              {' · '}
                              {covered === subtopics.length
                                ? 'questions for every subtopic'
                                : `${covered} of ${subtopics.length} have questions`}
                            </>
                          )}
                        </span>
                      </span>
                    </button>
                    {hasQuestions && (
                      <Link
                        href={`/dashboard/quiz?subject=${encodeURIComponent(subjectName)}&topic=${encodeURIComponent(topic)}&mode=topic&back=${encodeURIComponent(slugPath)}`}
                        className="btn btn-quiet control-sm shrink-0"
                      >
                        Topic test
                      </Link>
                    )}
                  </div>

                  {expanded && (
                    <div className="mb-3 flex flex-col pl-6">
                      {/* The middle level. A theme with twenty-two subtopics
                          under it is a wall; the guide's own units are how a
                          teacher refers to them, so they are the heading. */}
                      {groupByUnit(subtopics).map(({ unit, code, items }) => (
                        <div key={unit || 'ungrouped'}>
                          {unit && (
                            <div className="flex items-baseline gap-2 pt-4 pb-1">
                              {code && (
                                <span
                                  className="text-[11.5px] font-semibold tabular-nums"
                                  style={{ color: 'var(--text-faint)' }}
                                >
                                  {code}
                                </span>
                              )}
                              <span className="text-[13px] font-medium">{unit}</span>
                            </div>
                          )}
                          <ul className="flex flex-col">
                      {items.map((item) => {
                        const key = progressKey(subjectName, item.subtopic)
                        const currentStatus = isDecayed(
                          progressDetail[key]?.status,
                          progressDetail[key]?.updatedAt
                        )
                          ? 'decaying'
                          : progress[key] || 'not_started'
                        const detail = progressDetail[key]
                        const bank = counts ? subtopicCountLabel(counts.get(key) || 0) : null
                        const conf = evidenceConfidence(detail?.answered || 0, counts ? counts.get(key) || 0 : null)

                        return (
                          <li
                            key={item.id}
                            className="group flex flex-col gap-2 border-t py-3 sm:flex-row sm:items-center sm:gap-4"
                            style={{ borderColor: 'var(--border)' }}
                          >
                            <span
                              className={`hidden h-2 w-2 shrink-0 rounded-full sm:block ${STATUS_COLORS[currentStatus]}`}
                              aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1">
                              <button
                                onClick={() => setDrawerItem(item)}
                                className="text-left text-[14px] underline-offset-2 transition-colors hover:text-[var(--brand)] hover:underline"
                                style={{ color: 'var(--text-body)' }}
                                title="Open your notes and a practice quiz"
                              >
                                {displaySubtopic(item.subtopic)}
                              </button>
                              {item.hl_only && (
                                <span
                                  title="Higher level only"
                                  className="ml-2 align-middle text-[10px] font-semibold uppercase tracking-[0.1em]"
                                  style={{ color: 'var(--text-faint)' }}
                                >
                                  HL
                                </span>
                              )}
                              {/* Shared with SL, taken further at HL: not the
                                  same thing as HL-only, and a student planning
                                  revision needs to see the difference. */}
                              {item.hl_extension && (
                                <span
                                  title="Studied at both levels, in more depth at HL"
                                  className="ml-2 align-middle text-[10px] font-semibold uppercase tracking-[0.1em]"
                                  style={{ color: 'var(--text-faint)' }}
                                >
                                  HL depth
                                </span>
                              )}
                              {bank && (
                                <span
                                  className="mt-0.5 block text-[12px]"
                                  style={{ color: COVERAGE_TONE[bank.tone] }}
                                  title={
                                    bank.empty
                                      ? 'Nothing to quiz on here yet. Questions are being written.'
                                      : bank.thin
                                        ? 'Few questions so far, so quizzes here repeat sooner and a level rests on less.'
                                        : 'Verified questions in this subtopic'
                                  }
                                >
                                  {bank.label}
                                </span>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-4">
                              <span
                                className={`text-[12.5px] font-medium ${STATUS_TEXT_COLORS[currentStatus]}`}
                                title={
                                  currentStatus === 'decaying'
                                    ? `Last proved ${daysSince(progressDetail[key]?.updatedAt)} days ago. ${
                                        daysOfFadeLeft(
                                          progressDetail[key]?.status,
                                          progressDetail[key]?.updatedAt
                                        ) ?? 0
                                      } days left before it drops to ${STATUS_LABELS[dropsTo(progressDetail[key]?.status)]}. One correct answer resets it.`
                                    : `Set by quiz results only. ${evidenceSentence(detail)}`
                                }
                              >
                                {STATUS_LABELS[currentStatus]}
                                {/* How much the level rests on, so a Mastered
                                    from three answers reads as provisional. */}
                                {conf.level !== 'none' && (
                                  <span className="block text-[11px] font-normal" style={{ color: 'var(--text-faint)' }}>
                                    {CONFIDENCE_LABELS[conf.level].toLowerCase()}
                                  </span>
                                )}
                              </span>
                              {lessonIds[item.subtopic] && (
                                <Link
                                  href={`/dashboard/lesson/${lessonIds[item.subtopic]}?back=${encodeURIComponent(slugPath)}`}
                                  className="btn btn-quiet control-sm"
                                >
                                  Lesson
                                </Link>
                              )}
                              {/* Five questions, marked as you go. The long
                                  version is a click further on, in the test
                                  builder; this is the one that gets done. */}
                              {bank?.empty ? (
                                <span
                                  className="btn btn-outline control-sm pointer-events-none opacity-40"
                                  aria-disabled="true"
                                >
                                  Quick 5
                                </span>
                              ) : (
                                <Link
                                  href={`/dashboard/quiz?subject=${encodeURIComponent(subjectName)}&topic=${encodeURIComponent(item.topic)}&subtopic=${encodeURIComponent(item.subtopic)}&count=5&review=practice&back=${encodeURIComponent(slugPath)}`}
                                  className="btn btn-outline control-sm"
                                >
                                  Quick 5
                                </Link>
                              )}
                            </div>
                          </li>
                        )
                      })}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        )}
      </Page>

      <PaperPicker
        open={papersOpen}
        onClose={() => setPapersOpen(false)}
        subject={subjectName}
        curriculum={profile?.curriculum}
        examYear={Number(profile?.grad_year) || null}
        backHref={slugPath}
      />

      <NotesDrawer
        open={!!drawerItem}
        onClose={() => setDrawerItem(null)}
        subject={subjectName}
        topic={drawerItem?.topic}
        subtopic={drawerItem?.subtopic}
        hlOnly={drawerItem?.hl_only}
        quizHref={
          drawerItem
            ? `/dashboard/quiz?subject=${encodeURIComponent(subjectName)}&topic=${encodeURIComponent(drawerItem.topic)}&subtopic=${encodeURIComponent(drawerItem.subtopic)}&back=${encodeURIComponent(slugPath)}`
            : null
        }
      />
    </DashboardLayout>
  )
}
