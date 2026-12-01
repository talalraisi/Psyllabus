'use client'

/**
 * How much of the app a student is shown, by how much they have done.
 *
 * Everything at once was the problem: a new account opened on a welcome tour,
 * a study-plan form, eight ways to study, a timer, a streak and fourteen menu
 * items, before a single question. Most left without answering one. Now the
 * app starts small and grows with them:
 *
 *   new      no test finished    subjects, tests, flashcards and Syllabi
 *   started  one or two          + progress, redemption, exam papers
 *   full     three or more       everything
 *
 * "Show everything" in the menu skips straight to full, for anyone who wants
 * it. Admins always see everything.
 */

import { useEffect, useSyncExternalStore } from 'react'
import { createClient } from '@/lib/supabase'

export const STAGE = { new: 0, started: 1, full: 2 }

const COUNT_KEY = (id) => `psy:tests-done:v1:${id}`
const ALL_KEY = (id) => `psy:show-all:v1:${id}`
const EVENT = 'psy:stage'

// What this tab knows, so moving between pages (each renders its own layout)
// does not start from nothing and flicker the menu.
const current = { id: null, tests: null, all: false, asked: false }

export function stageFor(tests, { admin = false, all = false } = {}) {
  if (admin || all) return STAGE.full
  if (tests == null) return STAGE.new
  return tests >= 3 ? STAGE.full : tests >= 1 ? STAGE.started : STAGE.new
}

function adopt(id) {
  if (current.id === id) return
  current.id = id
  current.tests = null
  current.all = false
  current.asked = false
  try {
    const kept = localStorage.getItem(COUNT_KEY(id))
    if (kept != null) current.tests = Number(kept)
    current.all = localStorage.getItem(ALL_KEY(id)) === '1'
  } catch {
    // Blocked storage: the count comes from the database instead.
  }
}

function announce() {
  try {
    window.dispatchEvent(new Event(EVENT))
  } catch {
    // Nothing listening.
  }
}

/** The number of tests this student has finished, from a page that counted them. */
export function rememberTests(id, tests) {
  if (!id || tests == null) return
  adopt(id)
  current.asked = true
  if (current.tests === tests) return
  current.tests = tests
  try {
    localStorage.setItem(COUNT_KEY(id), String(tests))
  } catch {
    // Counted again next visit.
  }
  announce()
}

/** One more test finished, so the next page already shows what it unlocked. */
export function noteTestDone(id) {
  if (!id) return
  adopt(id)
  rememberTests(id, (current.tests || 0) + 1)
}

export function showEverything(id) {
  if (!id) return
  adopt(id)
  current.all = true
  try {
    localStorage.setItem(ALL_KEY(id), '1')
  } catch {
    // For this tab only.
  }
  announce()
}

const subscribe = (fn) => {
  window.addEventListener(EVENT, fn)
  return () => window.removeEventListener(EVENT, fn)
}

/** { stage, tests } for the signed-in student; tests is null until known. */
export function useStage(profile) {
  const id = profile?.id || null
  // Read from this tab's copy, so a page change starts where the last left off.
  const tests = useSyncExternalStore(subscribe, () => current.tests, () => null)
  const all = useSyncExternalStore(subscribe, () => current.all, () => false)

  useEffect(() => {
    if (!id) return
    if (current.id !== id) {
      adopt(id)
      announce()
    }
    // Asked once a tab; finishing a test updates it directly (noteTestDone).
    if (current.asked) return
    current.asked = true
    createClient()
      .from('quiz_attempts')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', id)
      .not('completed_at', 'is', null)
      .then(({ count, error }) => {
        if (!error && count != null) rememberTests(id, count)
      })
  }, [id])

  return { tests, stage: stageFor(tests, { admin: !!profile?.is_admin, all }) }
}
