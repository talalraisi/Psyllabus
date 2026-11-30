/**
 * The test you are in the middle of, kept on this device.
 *
 * A test lived only in the page: open Syllabi in full, go to the dashboard,
 * or let a phone put the tab to sleep, and the questions, your answers and
 * the clock were gone. Now every change is written here, the quiz page picks
 * it up when you return to the same test, and every other page offers to
 * take you back to it.
 *
 * One test at a time: starting another replaces it. Kept a day, then dropped.
 * Only ids and your answers are stored; the questions are read again.
 */

const KEY = 'psy:quiz:open:v1'
const MAX_AGE = 24 * 3600 * 1000
const EVENT = 'psy:quiz-open'

export function readOpenQuiz(userId) {
  try {
    const entry = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (!entry || Date.now() - entry.savedAt > MAX_AGE) return null
    if (userId && entry.userId !== userId) return null
    return entry
  } catch {
    return null
  }
}

export function saveOpenQuiz(entry) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...entry, savedAt: Date.now() }))
  } catch {
    // Not kept: private mode or a full store. The test still runs.
  }
}

export function clearOpenQuiz() {
  try {
    localStorage.removeItem(KEY)
    window.dispatchEvent(new Event(EVENT))
  } catch {
    // Nothing kept, nothing to clear.
  }
}

/** Calls `fn` when a test is finished or dropped (here or in another tab). */
export function onOpenQuizChange(fn) {
  const onStorage = (e) => {
    if (e.key === KEY) fn()
  }
  window.addEventListener(EVENT, fn)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(EVENT, fn)
    window.removeEventListener('storage', onStorage)
  }
}
