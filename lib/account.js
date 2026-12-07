import { useSyncExternalStore } from 'react'

/**
 * Students and teachers. A teacher account is someone teaching the course,
 * using the app for their own preparation: there is no link to any student
 * and no student's results are ever shown to them (scripts/113).
 *
 * No 'use client' here: lib/access.js, which the API routes use too, needs
 * isTeacher on the server. The hook is only ever called from client pages.
 */
export const isTeacher = (profile) => profile?.account_type === 'teacher'

/*
 * Pages render before the profile has loaded, and used to draw the student
 * menu and dashboard for that moment, so a teacher saw them flash up on every
 * page. The account type is remembered on this device to draw the right one
 * from the start. Also what sign-up chose, before there is a profile at all.
 */
const KEY = 'psy:account-type'
const listeners = new Set()

export function rememberAccountType(type) {
  if (type !== 'teacher' && type !== 'student') return
  try {
    if (localStorage.getItem(KEY) === type) return
    localStorage.setItem(KEY, type)
  } catch {
    return
  }
  listeners.forEach((l) => l())
}

export function rememberedAccountType() {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

/** True when this device's last account was a teacher's (until the profile says). */
export function useTeacherHint() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => rememberedAccountType() === 'teacher',
    () => false
  )
}
