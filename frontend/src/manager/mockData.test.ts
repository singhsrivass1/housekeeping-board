import { describe, expect, it } from 'vitest'
import { generateHotel, nineAm } from './mockData'
import { isOverdue } from './priority'

const now = nineAm(new Date(2026, 11, 17))
const minutesFromNow = (iso: string) => (new Date(iso).getTime() - now.getTime()) / 60_000

describe('generateHotel', () => {
  it('makes the same hotel every time (and a different one for another seed)', () => {
    expect(generateHotel(now)).toEqual(generateHotel(now))
    expect(generateHotel(now, 2)).not.toEqual(generateHotel(now))
  })

  it('makes exactly 500 rooms: floors 1-20, numbered 101-125 ... 2001-2025', () => {
    const { rooms } = generateHotel(now)
    expect(rooms).toHaveLength(500)
    for (let floor = 1; floor <= 20; floor++) {
      const expected = Array.from({ length: 25 }, (_, i) => String(floor * 100 + i + 1))
      expect(rooms.filter((r) => r.floor === floor).map((r) => r.number)).toEqual(expected)
    }
  })

  it('follows the rules for each field', () => {
    const { rooms, cleaners } = generateHotel(now)
    expect(rooms.filter((r) => r.status === 'dirty')).toHaveLength(120)
    for (const r of rooms) {
      // dirtySince only for rooms that aren't clean yet, at most 135 minutes ago.
      expect(r.dirtySince !== null).toBe(r.status === 'dirty' || r.status === 'cleaning')
      if (r.dirtySince) expect(minutesFromNow(r.dirtySince)).toBeGreaterThanOrEqual(-135)
      // Arrivals are today, 09:30 to 19:45 (30 minutes to 10.75 hours after 09:00).
      if (r.arrivalTime) {
        expect(new Date(r.arrivalTime).toDateString()).toBe(now.toDateString())
        expect(minutesFromNow(r.arrivalTime)).toBeGreaterThanOrEqual(30)
        expect(minutesFromNow(r.arrivalTime)).toBeLessThanOrEqual(645)
      }
      if (r.assignee) expect(cleaners.map((c) => c.id)).toContain(r.assignee)
    }
    // Enough overdue rooms to matter, not so many the dashboard is all red.
    const overdue = rooms.filter((r) => isOverdue(r, now)).length
    expect(overdue).toBeGreaterThanOrEqual(15)
    expect(overdue).toBeLessThanOrEqual(25)
    // And some are overdue because a guest arrives within the hour and the room isn't ready.
    const guestSoon = rooms.filter((r) => r.arrivalTime && r.status !== 'ready' && minutesFromNow(r.arrivalTime) < 60)
    expect(guestSoon.length).toBeGreaterThanOrEqual(3)

    expect(cleaners).toHaveLength(10)
    expect(cleaners.flatMap((c) => c.homeFloors).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 1),
    )
  })
})
