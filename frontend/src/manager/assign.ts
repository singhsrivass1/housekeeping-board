// Who should clean what next, and how much each cleaner has on their plate. Pure functions.
import { scoreRoom } from './priority'
import type { Cleaner, Room } from './types'

export interface Workload {
  assigned: number // dirty rooms waiting for them
  inProgress: number // rooms they are cleaning now
  doneToday: number // ready rooms they cleaned today
}

export function cleanerWorkload(rooms: Room[], cleaners: Cleaner[]): Map<string, Workload> {
  const workload = new Map<string, Workload>(
    cleaners.map((cleaner) => [cleaner.id, { assigned: 0, inProgress: 0, doneToday: 0 }]),
  )
  for (const room of rooms) {
    if (room.assignee === null) continue
    const counts = workload.get(room.assignee)
    if (!counts) continue // assigned to someone who isn't in this list
    if (room.status === 'dirty') counts.assigned++
    else if (room.status === 'cleaning') counts.inProgress++
    else if (room.status === 'ready') counts.doneToday++
  }
  return workload
}

// Hands out the unassigned dirty rooms, most urgent first. Returns each cleaner's suggested rooms
// in the order to clean them. Nothing is changed; this is only a suggestion.
export function suggestCleanNext(rooms: Room[], cleaners: Cleaner[], now: Date): Map<string, string[]> {
  const plan = new Map<string, string[]>(cleaners.map((cleaner) => [cleaner.id, []]))
  if (cleaners.length === 0) return plan

  // A cleaner's load: rooms already waiting for them or being cleaned, plus the ones handed out here.
  const workload = cleanerWorkload(rooms, cleaners)
  const load = new Map<string, number>(
    cleaners.map((cleaner) => {
      const counts = workload.get(cleaner.id)!
      return [cleaner.id, counts.assigned + counts.inProgress]
    }),
  )

  const toAssign = rooms
    .filter((room) => room.status === 'dirty' && room.assignee === null)
    .map((room) => ({ room, score: scoreRoom(room, now).score }))
    .sort((a, b) => b.score - a.score)

  for (const { room } of toAssign) {
    const lowest = Math.min(...load.values())
    const leastLoaded = cleaners.filter((cleaner) => load.get(cleaner.id) === lowest)
    // Among the least-loaded cleaners, prefer one who works this floor. A home-floor cleaner who
    // already has 1 more room doesn't get it: they would end up 2 ahead, and loads must stay
    // within 1 of each other (max - min <= 1).
    const cleaner = leastLoaded.find((c) => c.homeFloors.includes(room.floor)) ?? leastLoaded[0]
    plan.get(cleaner.id)!.push(room.number)
    load.set(cleaner.id, lowest + 1)
  }
  return plan
}
