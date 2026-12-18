// How urgent a room is to clean, as a score (higher = sooner) plus the reasons behind it.
// Pure functions: the same room and `now` always give the same answer.
import type { Room } from './types'

// Every weight in one place. Points add up; a room's score is the sum of the ones that apply.
export const WEIGHTS = {
  arrivalPassed: 300, // the guest's arrival time has already passed: the biggest boost
  arrivalWithin2h: 200,
  arrivalWithin4h: 100,
  pointsPerDirtyMinute: 1,
  maxDirtyPoints: 120, // the cap: dirty for 2 hours or 5 hours counts the same
  vip: 50,
  // The overrides are bigger than everything above put together (300 + 120 + 50 = 470), so
  // "urgent" is always on top and "low" always at the bottom. Within each group the usual
  // points still decide the order.
  urgent: 1000,
  low: -1000,
}

// When a room counts as overdue, in minutes.
export const OVERDUE = {
  dirtyMinutes: 120, // dirty for more than this
  arrivalMinutes: 60, // a guest arrives in less than this and the room isn't ready
}

// Whole minutes from `now` until `iso` (negative once it has passed), and since `iso`.
function minutesUntil(iso: string, now: Date): number {
  return Math.floor((new Date(iso).getTime() - now.getTime()) / 60_000)
}
function minutesSince(iso: string, now: Date): number {
  return Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000)
}

// "11:00" in local time. Also used by the manager page.
export function clock(iso: string): string {
  const time = new Date(iso)
  return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`
}

export function scoreRoom(room: Room, now: Date): { score: number; reasons: string[] } {
  let score = 0
  const reasons: string[] = []

  if (room.priorityOverride === 'urgent') {
    score += WEIGHTS.urgent
    reasons.push('Manager: urgent')
  } else if (room.priorityOverride === 'low') {
    score += WEIGHTS.low
    reasons.push('Manager: low')
  }

  if (room.arrivalTime) {
    const minutes = minutesUntil(room.arrivalTime, now)
    if (minutes < 0) {
      score += WEIGHTS.arrivalPassed
      reasons.push(`Guest arrived ${clock(room.arrivalTime)}`)
    } else if (minutes <= 120) {
      score += WEIGHTS.arrivalWithin2h
      reasons.push(`Guest arrives ${clock(room.arrivalTime)}`)
    } else if (minutes <= 240) {
      score += WEIGHTS.arrivalWithin4h
      reasons.push(`Guest arrives ${clock(room.arrivalTime)}`)
    }
  }

  if (room.dirtySince) {
    const minutes = minutesSince(room.dirtySince, now)
    score += Math.min(minutes * WEIGHTS.pointsPerDirtyMinute, WEIGHTS.maxDirtyPoints)
    reasons.push(`Dirty ${minutes} min`)
  }

  if (room.vip) {
    score += WEIGHTS.vip
    reasons.push('VIP')
  }

  return { score, reasons }
}

// Overdue because of an arrival: a guest arrives in under 60 minutes (or has already arrived)
// and the room isn't ready.
export function isArrivalOverdue(room: Room, now: Date): boolean {
  return (
    room.arrivalTime !== null &&
    room.status !== 'ready' &&
    minutesUntil(room.arrivalTime, now) < OVERDUE.arrivalMinutes
  )
}

// Overdue: dirty for more than 120 minutes, or overdue because of an arrival.
export function isOverdue(room: Room, now: Date): boolean {
  const dirtyTooLong = room.dirtySince !== null && minutesSince(room.dirtySince, now) > OVERDUE.dirtyMinutes
  return dirtyTooLong || isArrivalOverdue(room, now)
}
