import { describe, expect, it } from 'vitest'
import { generateHotel, nineAm } from './mockData'

const now = nineAm(new Date(2026, 11, 17))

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
      // dirtySince only for rooms that aren't clean yet; arrivals are today.
      expect(r.dirtySince !== null).toBe(r.status === 'dirty' || r.status === 'cleaning')
      if (r.arrivalTime) expect(new Date(r.arrivalTime).toDateString()).toBe(now.toDateString())
      if (r.assignee) expect(cleaners.map((c) => c.id)).toContain(r.assignee)
    }

    expect(cleaners).toHaveLength(10)
    expect(cleaners.flatMap((c) => c.homeFloors).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 1),
    )
  })
})
