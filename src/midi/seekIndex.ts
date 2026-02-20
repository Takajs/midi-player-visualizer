import type { Note } from '../types'

// Notes must be sorted by startTime
export function buildSortedNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => a.startTime - b.startTime)
}

// Binary search: find index of first note where startTime + duration >= time
function lowerBound(notes: Note[], time: number): number {
  let lo = 0, hi = notes.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (notes[mid].startTime + notes[mid].duration < time) lo = mid + 1
    else hi = mid
  }
  return lo
}

// Binary search: find index of first note where startTime >= time
function lowerBoundByStart(notes: Note[], time: number): number {
  let lo = 0, hi = notes.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (notes[mid].startTime < time) lo = mid + 1
    else hi = mid
  }
  return lo
}

export function findActiveNotes(sortedNotes: Note[], time: number): Note[] {
  const result: Note[] = []
  const start = lowerBound(sortedNotes, time)
  for (let i = start; i < sortedNotes.length; i++) {
    const n = sortedNotes[i]
    if (n.startTime > time) break
    if (n.startTime <= time && time < n.startTime + n.duration) {
      result.push(n)
    }
  }
  return result
}

export function findUpcomingNotes(sortedNotes: Note[], time: number, lookaheadSec: number): Note[] {
  const result: Note[] = []
  const start = lowerBoundByStart(sortedNotes, time)
  const end = time + lookaheadSec
  for (let i = start; i < sortedNotes.length; i++) {
    const n = sortedNotes[i]
    if (n.startTime >= end) break
    result.push(n)
  }
  return result
}
