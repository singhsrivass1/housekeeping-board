import { describe, expect, it } from 'vitest'
import { countRooms, matchesFilters, rankQueue, roomsByFloor } from './selectors'
import { NO_FILTERS, UNASSIGNED, type Filters } from './state'
import type { Room } from './types'

const now = new Date(2026, 11, 18, 9, 0) // 09:00 local
const minutesFromNow = (minutes: number) => new Date(now.getTime() + minutes * 60_000).toISOString()

function room(number: string, changes: Partial<Room> = {}): Room {
  return {
    number,
    floor: Math.floor(Number(number) / 100),
    status: 'dirty',
    dirtySince: minutesFromNow(-10),
    arrivalTime: null,
    vip: false,
    assignee: null,
    priorityOverride: null,
    ...changes,
  }
}

const rooms = [
  room('101', { assignee: 'c1' }),
  room('102', { dirtySince: minutesFromNow(-130) }), // overdue
  room('201', { status: 'cleaning', assignee: 'c2' }),
  room('202', { status: 'occupied', dirtySince: null, arrivalTime: minutesFromNow(90) }), // arriving soon
  room('1201', { status: 'ready', dirtySince: null, arrivalTime: minutesFromNow(60) }), // ready, so not "soon"
]
const shown = (filters: Partial<Filters>) =>
  rooms.filter((r) => matchesFilters(r, { ...NO_FILTERS, ...filters }, now)).map((r) => r.number)

describe('selectors', () => {
  it('ranks the rooms that need action, most urgent first', () => {
    // 202 is occupied with a guest in 90 minutes (a late checkout risk); 1201 is ready, so it's not in.
    expect(rankQueue(rooms, now).map((row) => row.room.number)).toEqual(['202', '102', '101', '201'])
  })

  it('adds occupied rooms whose next guest is due within 2 hours, as a late checkout risk', () => {
    const queue = rankQueue(
      [
        room('301', { status: 'occupied', dirtySince: null, arrivalTime: minutesFromNow(30) }),
        room('302', { status: 'occupied', dirtySince: null, arrivalTime: minutesFromNow(90) }),
        room('303', { status: 'occupied', dirtySince: null, arrivalTime: minutesFromNow(150) }), // later: not yet
        room('304', { status: 'ready', dirtySince: null, arrivalTime: minutesFromNow(30) }), // ready: fine
      ],
      now,
    )
    expect(queue.map((row) => row.room.number)).toEqual(['301', '302'])
    expect(queue[0]).toMatchObject({ lateCheckout: true, overdue: true, reasons: ['Late checkout risk', 'Guest arrives 09:30'] })
    expect(queue[1]).toMatchObject({ lateCheckout: true, overdue: false, reasons: ['Late checkout risk', 'Guest arrives 10:30'] })
  })

  it('counts the whole hotel for the top bar', () => {
    expect(countRooms(rooms, now)).toEqual({ dirty: 2, cleaning: 1, overdue: 1, arrivingSoon: 1 })
  })

  it('applies each filter', () => {
    expect(shown({})).toEqual(['101', '102', '201', '202', '1201'])
    expect(shown({ search: '12' })).toEqual(['1201']) // the start of the number
    expect(shown({ floor: 2 })).toEqual(['201', '202'])
    expect(shown({ status: 'cleaning' })).toEqual(['201'])
    expect(shown({ cleaner: 'c1' })).toEqual(['101'])
    expect(shown({ cleaner: UNASSIGNED })).toEqual(['102', '202', '1201'])
    expect(shown({ overdueOnly: true })).toEqual(['102'])
    expect(shown({ arrivingSoon: true })).toEqual(['202'])
    expect(shown({ floor: 1, cleaner: UNASSIGNED })).toEqual(['102']) // filters combine
  })

  it('groups rooms by floor, top floor first', () => {
    expect(roomsByFloor(rooms).map((f) => [f.floor, f.rooms.map((r) => r.number)])).toEqual([
      [12, ['1201']],
      [2, ['201', '202']],
      [1, ['101', '102']],
    ])
  })
})
