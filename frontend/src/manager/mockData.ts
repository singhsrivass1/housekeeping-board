// A made-up 500-room hotel for the manager dashboard. It is seeded, so every run (and every test)
// gets exactly the same rooms. All times are worked out from the `now` passed in, never the clock.
import type { Cleaner, Room, RoomStatus } from './types'

export const FLOORS = 20
export const ROOMS_PER_FLOOR = 25

const CLEANER_NAMES = ['Ana', 'Ben', 'Carla', 'Dev', 'Elif', 'Femi', 'Grace', 'Hiro', 'Ines', 'Jamal']

// The dashboard's "now": 09:00 local time on the given day. The caller passes in the day.
export function nineAm(day: Date): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0)
}

// A tiny seeded random number generator (a "linear congruential generator"): each call multiplies
// and adds fixed numbers, keeping the remainder. The same seed always gives the same sequence of
// numbers between 0 and 1. (The numbers stay below 2^53, so JavaScript's arithmetic is exact.)
export function seededRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

// The 9 am mix. The counts add up to the 500 rooms (20 floors x 25).
const STATUS_MIX: [RoomStatus, number][] = [
  ['occupied', 260],
  ['dirty', 120],
  ['cleaning', 30],
  ['ready', 90],
]

// One status per room, in random order (a Fisher-Yates shuffle: walk back from the end and swap
// each spot with a random spot at or before it).
function shuffledStatuses(random: () => number): RoomStatus[] {
  const statuses = STATUS_MIX.flatMap(([status, count]) => Array<RoomStatus>(count).fill(status))
  for (let i = statuses.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const swap = statuses[i]
    statuses[i] = statuses[j]
    statuses[j] = swap
  }
  return statuses
}

export function generateHotel(now: Date, seed = 1): { rooms: Room[]; cleaners: Cleaner[] } {
  const random = seededRandom(seed)
  const chance = (probability: number) => random() < probability
  const whole = (max: number) => Math.floor(random() * max) // 0 ... max - 1
  const minutesFromNow = (minutes: number) => new Date(now.getTime() + minutes * 60_000).toISOString()

  // Cleaner 1 looks after floors 1-2, cleaner 2 floors 3-4, ... cleaner 10 floors 19-20.
  const cleaners: Cleaner[] = CLEANER_NAMES.map((name, i) => ({
    id: `c${i + 1}`,
    name,
    homeFloors: [2 * i + 1, 2 * i + 2],
  }))
  const homeCleaner = (floor: number) => cleaners[Math.floor((floor - 1) / 2)].id

  const statuses = shuffledStatuses(random)
  const rooms: Room[] = []
  for (let floor = 1; floor <= FLOORS; floor++) {
    for (let n = 1; n <= ROOMS_PER_FLOOR; n++) {
      const status = statuses[rooms.length]
      const notClean = status === 'dirty' || status === 'cleaning'
      // Always someone on a room being cleaned; 40% of dirty rooms already have a cleaner; half the
      // ready rooms were cleaned today and keep that cleaner's id (that is "done today").
      const hasCleaner =
        status === 'cleaning' || (status === 'dirty' && chance(0.4)) || (status === 'ready' && chance(0.5))
      const override = status === 'dirty' ? random() : 1 // managers flag only dirty rooms

      rooms.push({
        number: String(floor * 100 + n),
        floor,
        status,
        // Dirty for 5 to 140 minutes, so about 1 in 7 of these rooms is past the 120-minute mark.
        dirtySince: notClean ? minutesFromNow(-(5 + whole(136))) : null,
        // About 30% of rooms have a guest arriving today: 11:00 to 19:45 (now is 09:00), every 15 min.
        arrivalTime: chance(0.3) ? minutesFromNow(120 + 15 * whole(36)) : null,
        vip: chance(0.05),
        assignee: hasCleaner ? homeCleaner(floor) : null,
        // About 3% of dirty rooms are flagged urgent and 3% low.
        priorityOverride: override < 0.03 ? 'urgent' : override < 0.06 ? 'low' : null,
      })
    }
  }
  return { rooms, cleaners }
}
