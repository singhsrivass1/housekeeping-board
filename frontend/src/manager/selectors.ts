// What the manager page shows, worked out from the state. Pure functions: the components call
// them inside useMemo, so they only run again when the rooms, filters or cleaners change.
import { isArrivalOverdue, isOverdue, scoreRoom } from './priority'
import { UNASSIGNED, type CountKey, type Filters } from './state'
import type { Cleaner, Room } from './types'

export interface QueueRow {
  room: Room
  score: number
  reasons: string[]
  overdue: boolean
  lateCheckout: boolean // occupied, and the next guest is due within 2 hours: nothing to clean yet
}

// An occupied room whose next guest is due within 2 hours (or already overdue because of the
// arrival): someone has to chase the checkout. It covers both arrival rules in the top bar, so the
// "Overdue" and "Arriving in 2h" counts always equal their queue rows.
function isLateCheckoutRisk(room: Room, now: Date): boolean {
  return room.status === 'occupied' && (isArrivalOverdue(room, now) || arrivingSoonNotReady(room, now))
}

// The "Needs action" queue, most urgent first: dirty and cleaning rooms, plus late checkout risks
// (so every room behind a top-bar count is in it).
export function rankQueue(rooms: Room[], now: Date): QueueRow[] {
  return rooms
    .filter((room) => room.status === 'dirty' || room.status === 'cleaning' || isLateCheckoutRisk(room, now))
    .map((room) => {
      const { score, reasons } = scoreRoom(room, now)
      const lateCheckout = isLateCheckoutRisk(room, now)
      return {
        room,
        score,
        reasons: lateCheckout ? ['Late checkout risk', ...reasons] : reasons,
        overdue: isOverdue(room, now),
        lateCheckout,
      }
    })
    .sort((a, b) => b.score - a.score)
}

// The queue rows that pass the filters: what the "Needs action" tab shows.
export function filterQueue(queue: QueueRow[], filters: Filters, now: Date): QueueRow[] {
  return queue.filter((row) => matchesFilters(row.room, filters, now))
}

// A guest arrives within the next 2 hours and the room isn't ready.
export function arrivingSoonNotReady(room: Room, now: Date): boolean {
  if (room.arrivalTime === null || room.status === 'ready') return false
  const minutes = (new Date(room.arrivalTime).getTime() - now.getTime()) / 60_000
  return minutes >= 0 && minutes <= 120
}

// The numbers in the top bar, over all rooms (filters don't change them).
export function countRooms(rooms: Room[], now: Date): Record<CountKey, number> {
  return {
    dirty: rooms.filter((room) => room.status === 'dirty').length,
    cleaning: rooms.filter((room) => room.status === 'cleaning').length,
    overdue: rooms.filter((room) => isOverdue(room, now)).length,
    arrivingSoon: rooms.filter((room) => arrivingSoonNotReady(room, now)).length,
  }
}

// Room numbers, as sets, for quick "is this room overdue / shown?" checks in the floor grid.
export function overdueRooms(rooms: Room[], now: Date): Set<string> {
  return new Set(rooms.filter((room) => isOverdue(room, now)).map((room) => room.number))
}
export function matchingRooms(rooms: Room[], filters: Filters, now: Date): Set<string> {
  return new Set(rooms.filter((room) => matchesFilters(room, filters, now)).map((room) => room.number))
}

// Whether a top-bar count's filter is on.
export function isCountOn(filters: Filters, count: CountKey): boolean {
  if (count === 'overdue') return filters.overdueOnly
  if (count === 'arrivingSoon') return filters.arrivingSoon
  return filters.status === count
}

export function hasFilters(filters: Filters): boolean {
  return (
    filters.search.trim() !== '' ||
    filters.floor !== null ||
    filters.status !== null ||
    filters.cleaner !== null ||
    filters.overdueOnly ||
    filters.arrivingSoon
  )
}

export function matchesFilters(room: Room, filters: Filters, now: Date): boolean {
  const search = filters.search.trim()
  if (search !== '' && !room.number.startsWith(search)) return false
  if (filters.floor !== null && room.floor !== filters.floor) return false
  if (filters.status !== null && room.status !== filters.status) return false
  if (filters.cleaner === UNASSIGNED && room.assignee !== null) return false
  if (filters.cleaner !== null && filters.cleaner !== UNASSIGNED && room.assignee !== filters.cleaner) return false
  if (filters.overdueOnly && !isOverdue(room, now)) return false
  if (filters.arrivingSoon && !arrivingSoonNotReady(room, now)) return false
  return true
}

// Rooms grouped by floor, top floor first (as in the building), each floor in room order.
export function roomsByFloor(rooms: Room[]): { floor: number; rooms: Room[] }[] {
  const floors = new Map<number, Room[]>()
  for (const room of rooms) {
    const floor = floors.get(room.floor) ?? []
    floor.push(room)
    floors.set(room.floor, floor)
  }
  return [...floors].sort(([a], [b]) => b - a).map(([floor, rooms]) => ({ floor, rooms }))
}

export function cleanerName(cleaners: Cleaner[], id: string | null): string {
  return cleaners.find((cleaner) => cleaner.id === id)?.name ?? 'Unassigned'
}
