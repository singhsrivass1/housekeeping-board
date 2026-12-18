// All of the manager page's state, changed only by managerReducer (used with React's useReducer).
// It lives in memory: reloading the page starts again from the mock hotel.
import { suggestCleanNext } from './assign'
import { generateHotel } from './mockData'
import type { Cleaner, Room, RoomStatus } from './types'

export const UNASSIGNED = 'unassigned' // the cleaner filter's "nobody yet" choice
export const CLEAN_NEXT_COUNT = 3 // suggestions shown (and accepted) per cleaner

export interface Filters {
  search: string // the start of a room number
  floor: number | null
  status: RoomStatus | null
  cleaner: string | null // a cleaner id, or UNASSIGNED
  overdueOnly: boolean
  arrivingSoon: boolean // a guest arrives in the next 2 hours and the room isn't ready
}

export const NO_FILTERS: Filters = {
  search: '',
  floor: null,
  status: null,
  cleaner: null,
  overdueOnly: false,
  arrivingSoon: false,
}

// The four counts in the top bar; clicking one turns its filter on or off.
export type CountKey = 'dirty' | 'cleaning' | 'overdue' | 'arrivingSoon'

export interface ManagerState {
  now: Date // the page's fixed "now"
  rooms: Room[]
  cleaners: Cleaner[]
  filters: Filters
  tab: 'queue' | 'floors'
  openRoom: string | null // the room whose details are showing
}

export type ManagerAction =
  | { type: 'assign'; room: string; cleaner: string | null }
  | { type: 'setOverride'; room: string; override: Room['priorityOverride'] }
  | { type: 'acceptSuggestions'; cleaner: string }
  | { type: 'setFilters'; filters: Partial<Filters> }
  | { type: 'toggleCount'; count: CountKey }
  | { type: 'clearFilters' }
  | { type: 'setTab'; tab: ManagerState['tab'] }
  | { type: 'openRoom'; room: string | null }

export function createInitialState(now: Date): ManagerState {
  const { rooms, cleaners } = generateHotel(now)
  return { now, rooms, cleaners, filters: NO_FILTERS, tab: 'queue', openRoom: null }
}

// A cleaner's top suggestions: what their card shows and what "Accept suggestions" assigns.
export function topSuggestions(plan: Map<string, string[]>, cleaner: string): string[] {
  return (plan.get(cleaner) ?? []).slice(0, CLEAN_NEXT_COUNT)
}

// A copy of the rooms where the ones in `numbers` get `changes`; the others stay the same objects.
function updateRooms(rooms: Room[], numbers: string[], changes: Partial<Room>): Room[] {
  return rooms.map((room) => (numbers.includes(room.number) ? { ...room, ...changes } : room))
}

export function managerReducer(state: ManagerState, action: ManagerAction): ManagerState {
  switch (action.type) {
    case 'assign':
      return { ...state, rooms: updateRooms(state.rooms, [action.room], { assignee: action.cleaner }) }

    case 'setOverride':
      return { ...state, rooms: updateRooms(state.rooms, [action.room], { priorityOverride: action.override }) }

    case 'acceptSuggestions': {
      const plan = suggestCleanNext(state.rooms, state.cleaners, state.now)
      const picks = topSuggestions(plan, action.cleaner)
      if (picks.length === 0) return state
      return { ...state, rooms: updateRooms(state.rooms, picks, { assignee: action.cleaner }) }
    }

    case 'setFilters':
      return { ...state, filters: { ...state.filters, ...action.filters } }

    case 'toggleCount': {
      const filters = state.filters
      if (action.count === 'overdue') return { ...state, filters: { ...filters, overdueOnly: !filters.overdueOnly } }
      if (action.count === 'arrivingSoon') return { ...state, filters: { ...filters, arrivingSoon: !filters.arrivingSoon } }
      // "dirty" or "cleaning": a status filter.
      const status = filters.status === action.count ? null : action.count
      return { ...state, filters: { ...filters, status } }
    }

    case 'clearFilters':
      return { ...state, filters: NO_FILTERS }

    case 'setTab':
      return { ...state, tab: action.tab }

    case 'openRoom':
      return { ...state, openRoom: action.room }
  }
}
