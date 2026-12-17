import { describe, expect, it } from 'vitest'
import { cleanerWorkload, suggestCleanNext } from './assign'
import { generateHotel, nineAm } from './mockData'
import type { Cleaner, Room } from './types'

const now = new Date(2026, 11, 17, 9, 0) // 09:00 local
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString()

// An unassigned dirty room; the floor comes from the number ("301" is on floor 3).
function room(number: string, changes: Partial<Room> = {}): Room {
  return {
    number,
    floor: Math.floor(Number(number) / 100),
    status: 'dirty',
    dirtySince: minutesAgo(10),
    arrivalTime: null,
    vip: false,
    assignee: null,
    priorityOverride: null,
    ...changes,
  }
}

const ana: Cleaner = { id: 'ana', name: 'Ana', homeFloors: [1, 2] }
const ben: Cleaner = { id: 'ben', name: 'Ben', homeFloors: [3, 4] }
const cara: Cleaner = { id: 'cara', name: 'Cara', homeFloors: [5, 6] }

// Each cleaner's load after the suggestion: rooms waiting for them or being cleaned, plus new ones.
function loadsAfter(rooms: Room[], cleaners: Cleaner[], plan: Map<string, string[]>): number[] {
  const workload = cleanerWorkload(rooms, cleaners)
  return cleaners.map((c) => workload.get(c.id)!.assigned + workload.get(c.id)!.inProgress + plan.get(c.id)!.length)
}
const spread = (loads: number[]) => Math.max(...loads) - Math.min(...loads)

describe('suggestCleanNext', () => {
  it('hands out only unassigned dirty rooms, most urgent first', () => {
    const rooms = [
      room('101', { dirtySince: minutesAgo(5) }),
      room('102', { dirtySince: minutesAgo(90) }),
      room('103', { priorityOverride: 'urgent' }),
      room('104', { assignee: 'ana' }), // already assigned
      room('105', { status: 'cleaning', assignee: 'ana' }),
      room('106', { status: 'ready', dirtySince: null }),
    ]
    expect(suggestCleanNext(rooms, [ana], now).get('ana')).toEqual(['103', '102', '101'])
  })

  it('keeps the workload balanced (max - min <= 1), counting rooms they already have', () => {
    // Hard case: every new room is on Ana's floor, and Ben already has two rooms.
    const rooms = [
      room('120', { assignee: 'ben' }),
      room('121', { status: 'cleaning', assignee: 'ben' }),
      ...['101', '102', '103', '104', '105', '106', '107', '108', '109', '110', '111'].map((n) => room(n)),
    ]
    const plan = suggestCleanNext(rooms, [ana, ben, cara], now)
    expect(loadsAfter(rooms, [ana, ben, cara], plan)).toEqual([5, 4, 4])
  })

  it('balances the generated hotel and suggests every unassigned dirty room once', () => {
    const { rooms, cleaners } = generateHotel(nineAm(now))
    const plan = suggestCleanNext(rooms, cleaners, now)
    expect(spread(loadsAfter(rooms, cleaners, plan))).toBeLessThanOrEqual(1)

    const unassignedDirty = rooms.filter((r) => r.status === 'dirty' && r.assignee === null).map((r) => r.number)
    expect([...plan.values()].flat().sort()).toEqual(unassignedDirty.sort())
  })

  it('prefers a cleaner who works that floor', () => {
    // Most urgent first: 101, 301, 102, 302. Each goes to whoever works that floor.
    const rooms = [
      room('101', { dirtySince: minutesAgo(90) }),
      room('301', { dirtySince: minutesAgo(80) }),
      room('102', { dirtySince: minutesAgo(70) }),
      room('302', { dirtySince: minutesAgo(60) }),
    ]
    const plan = suggestCleanNext(rooms, [ana, ben], now)
    expect(plan.get('ana')).toEqual(['101', '102'])
    expect(plan.get('ben')).toEqual(['301', '302'])
  })

  it('does not prefer the home floor when that would put the cleaner 2 rooms ahead', () => {
    // Ben already has a room, so the room on his floor goes to Ana (1 each, not Ben 2, Ana 0).
    const rooms = [room('302', { assignee: 'ben' }), room('301')]
    expect(suggestCleanNext(rooms, [ana, ben], now).get('ana')).toEqual(['301'])
  })
})

describe('cleanerWorkload', () => {
  it('counts assigned, in progress and done today per cleaner', () => {
    const rooms = [
      room('101', { assignee: 'ana' }),
      room('102', { assignee: 'ana' }),
      room('103', { status: 'cleaning', assignee: 'ana' }),
      room('104', { status: 'ready', dirtySince: null, assignee: 'ana' }),
      room('105', { status: 'ready', dirtySince: null, assignee: 'ben' }),
      room('106'), // nobody yet
    ]
    const workload = cleanerWorkload(rooms, [ana, ben])
    expect(workload.get('ana')).toEqual({ assigned: 2, inProgress: 1, doneToday: 1 })
    expect(workload.get('ben')).toEqual({ assigned: 0, inProgress: 0, doneToday: 1 })
  })
})
