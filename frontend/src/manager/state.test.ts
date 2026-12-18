import { describe, expect, it } from 'vitest'
import { suggestCleanNext } from './assign'
import { nineAm } from './mockData'
import { countRooms, filterQueue, rankQueue } from './selectors'
import {
  createInitialState,
  managerReducer,
  NO_FILTERS,
  topSuggestions,
  type CountKey,
  type ManagerAction,
  type ManagerState,
} from './state'

const now = nineAm(new Date(2026, 11, 18))
const start = () => createInitialState(now)
const room = (state: ManagerState, number: string) => state.rooms.find((r) => r.number === number)!
// The numbers of the rooms that are different objects in `after` than in `before`.
const changedRooms = (before: ManagerState, after: ManagerState) =>
  after.rooms.filter((r, i) => r !== before.rooms[i]).map((r) => r.number)

describe('managerReducer', () => {
  it('assigns, reassigns and unassigns a room, and changes nothing else', () => {
    const before = start()
    const target = before.rooms.find((r) => r.status === 'dirty' && r.assignee === null)!.number

    const assigned = managerReducer(before, { type: 'assign', room: target, cleaner: 'c3' })
    expect(room(assigned, target).assignee).toBe('c3')
    expect(changedRooms(before, assigned)).toEqual([target])

    const reassigned = managerReducer(assigned, { type: 'assign', room: target, cleaner: 'c5' })
    expect(room(reassigned, target).assignee).toBe('c5')

    const unassigned = managerReducer(reassigned, { type: 'assign', room: target, cleaner: null })
    expect(room(unassigned, target).assignee).toBeNull()
  })

  it('re-ranks the queue as soon as an override is set', () => {
    const before = start()
    const queue = rankQueue(before.rooms, now)

    // The top room marked "low" drops below every room that isn't low.
    const top = queue[0].room.number
    const lowered = rankQueue(managerReducer(before, { type: 'setOverride', room: top, override: 'low' }).rooms, now)
    const lowAt = lowered.findIndex((row) => row.room.number === top)
    expect(lowAt).toBeGreaterThan(0)
    expect(lowered.slice(lowAt + 1).every((row) => row.room.priorityOverride === 'low')).toBe(true)

    // A room from the middle marked "urgent" rises above every room that isn't urgent.
    const middle = queue.find((row, i) => i > 50 && row.room.priorityOverride === null)!.room.number
    const raised = rankQueue(managerReducer(before, { type: 'setOverride', room: middle, override: 'urgent' }).rooms, now)
    const urgentAt = raised.findIndex((row) => row.room.number === middle)
    expect(raised.slice(0, urgentAt).every((row) => row.room.priorityOverride === 'urgent')).toBe(true)

    // Back to none.
    const cleared = managerReducer(before, { type: 'setOverride', room: top, override: null })
    expect(room(cleared, top).priorityOverride).toBeNull()
  })

  it("accepts a cleaner's top 3 suggestions, and only those", () => {
    const before = start()
    const suggested = topSuggestions(suggestCleanNext(before.rooms, before.cleaners, now), 'c1')
    expect(suggested).toHaveLength(3)

    const after = managerReducer(before, { type: 'acceptSuggestions', cleaner: 'c1' })
    expect(changedRooms(before, after).sort()).toEqual([...suggested].sort())
    for (const number of suggested) expect(room(after, number).assignee).toBe('c1')
    // Now assigned, they aren't suggested to anyone any more.
    const stillSuggested = [...suggestCleanNext(after.rooms, after.cleaners, now).values()].flat()
    expect(stillSuggested.filter((number) => suggested.includes(number))).toEqual([])
  })

  it('changes nothing when there is nothing to suggest', () => {
    let state = start()
    for (const r of state.rooms.filter((r) => r.status === 'dirty' && r.assignee === null)) {
      state = managerReducer(state, { type: 'assign', room: r.number, cleaner: 'c2' })
    }
    expect(managerReducer(state, { type: 'acceptSuggestions', cleaner: 'c1' })).toBe(state)
  })

  it('merges filters, toggles the top-bar counts, and clears filters', () => {
    let state = managerReducer(start(), { type: 'setFilters', filters: { search: '12', floor: 12 } })
    state = managerReducer(state, { type: 'setFilters', filters: { overdueOnly: true } })
    expect(state.filters).toEqual({ ...NO_FILTERS, search: '12', floor: 12, overdueOnly: true })

    state = managerReducer(state, { type: 'toggleCount', count: 'dirty' })
    expect(state.filters.status).toBe('dirty')
    state = managerReducer(state, { type: 'toggleCount', count: 'cleaning' })
    expect(state.filters.status).toBe('cleaning') // one status at a time
    state = managerReducer(state, { type: 'toggleCount', count: 'cleaning' })
    expect(state.filters.status).toBeNull() // clicking again turns it off
    state = managerReducer(state, { type: 'toggleCount', count: 'overdue' })
    expect(state.filters.overdueOnly).toBe(false) // it was on
    state = managerReducer(state, { type: 'toggleCount', count: 'arrivingSoon' })
    expect(state.filters.arrivingSoon).toBe(true)

    expect(managerReducer(state, { type: 'clearFilters' }).filters).toEqual(NO_FILTERS)
  })

  // What the "Needs action" tab lists after clicking a top-bar count.
  function queueAfterClicking(count: CountKey) {
    const state = managerReducer(start(), { type: 'toggleCount', count })
    return filterQueue(rankQueue(state.rooms, now), state.filters, now)
  }

  it('clicking the Overdue count shows exactly as many queue rows as the count', () => {
    const shown = queueAfterClicking('overdue')
    expect(shown).toHaveLength(countRooms(start().rooms, now).overdue)
    // The case that used to go missing: occupied rooms overdue because a guest arrives soon.
    expect(shown.some((row) => row.room.status === 'occupied')).toBe(true)
  })

  it('clicking the Arriving in 2h count shows exactly as many queue rows as the count', () => {
    const shown = queueAfterClicking('arrivingSoon')
    expect(shown).toHaveLength(countRooms(start().rooms, now).arrivingSoon)
    // Occupied rooms with a guest due within 2 hours: late checkout risks.
    expect(shown.some((row) => row.room.status === 'occupied')).toBe(true)
  })

  it('clicking the Dirty or Cleaning count shows exactly as many queue rows as the count', () => {
    expect(queueAfterClicking('dirty')).toHaveLength(countRooms(start().rooms, now).dirty)
    expect(queueAfterClicking('cleaning')).toHaveLength(countRooms(start().rooms, now).cleaning)
  })

  it('switches tabs and opens and closes room details', () => {
    let state = managerReducer(start(), { type: 'setTab', tab: 'floors' })
    expect(state.tab).toBe('floors')
    state = managerReducer(state, { type: 'openRoom', room: '1205' })
    expect(state.openRoom).toBe('1205')
    expect(managerReducer(state, { type: 'openRoom', room: null }).openRoom).toBeNull()
  })

  it('never changes the state it is given', () => {
    const before = start()
    const copy = structuredClone(before)
    const actions: ManagerAction[] = [
      { type: 'assign', room: '101', cleaner: 'c9' },
      { type: 'setOverride', room: '101', override: 'urgent' },
      { type: 'acceptSuggestions', cleaner: 'c1' },
      { type: 'setFilters', filters: { floor: 3 } },
      { type: 'toggleCount', count: 'overdue' },
      { type: 'clearFilters' },
      { type: 'setTab', tab: 'floors' },
      { type: 'openRoom', room: '101' },
    ]
    for (const action of actions) managerReducer(before, action)
    expect(before).toEqual(copy)
  })
})
