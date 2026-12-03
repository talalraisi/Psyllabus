'use client'

import { useSyncExternalStore } from 'react'

/**
 * Questions hand-picked from the question bank for a worksheet, kept on this
 * device until the worksheet is made. One list per account, in the order
 * they were picked, at most MAX_PICKS.
 */

export const MAX_PICKS = 40
const KEY = (id) => `psy:ws-picks:v1:${id}`
const EMPTY = []
const cache = new Map()
const listeners = new Set()

function read(id) {
  if (!id) return EMPTY
  if (cache.has(id)) return cache.get(id)
  let list = EMPTY
  try {
    const raw = JSON.parse(localStorage.getItem(KEY(id)) || '[]')
    if (Array.isArray(raw)) list = raw.filter((x) => typeof x === 'string').slice(0, MAX_PICKS)
  } catch {
    // Unreadable: start empty.
  }
  cache.set(id, list)
  return list
}

function write(id, list) {
  cache.set(id, list)
  try {
    localStorage.setItem(KEY(id), JSON.stringify(list))
  } catch {
    // Kept for this visit only.
  }
  listeners.forEach((l) => l())
}

export function togglePick(id, questionId) {
  const list = read(id)
  if (list.includes(questionId)) write(id, list.filter((x) => x !== questionId))
  else if (list.length < MAX_PICKS) write(id, [...list, questionId])
}

export function setPicks(id, list) {
  write(id, list.slice(0, MAX_PICKS))
}

export function usePicks(id) {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => read(id),
    () => EMPTY
  )
}
