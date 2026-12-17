// Types for the manager dashboard. Separate from src/types.ts (the live backend's schemas):
// for now this data comes from mockData.ts.

export type RoomStatus = 'occupied' | 'dirty' | 'cleaning' | 'ready'

export interface Room {
  number: string // "101" ... "2025"
  floor: number // 1-20
  status: RoomStatus
  dirtySince: string | null // ISO time the room became dirty; null unless dirty or cleaning
  arrivalTime: string | null // ISO time a guest arrives today, or null
  vip: boolean
  // The cleaner's id. Dirty: assigned to them. Cleaning: they are on it. Ready: they cleaned it today.
  assignee: string | null
  priorityOverride: 'urgent' | 'low' | null // set by a manager
}

export interface Cleaner {
  id: string
  name: string
  homeFloors: number[] // the floors they usually work, so they walk less
}
