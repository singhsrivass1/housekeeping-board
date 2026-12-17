import { describe, expect, it } from 'vitest'
import { isOverdue, scoreRoom } from './priority'
import type { Room } from './types'

const now = new Date(2026, 11, 17, 9, 0) // 09:00 local
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString()
const at = (hours: number, minutes = 0) => new Date(2026, 11, 17, hours, minutes).toISOString()

// A dirty room with nothing special about it; each test changes what it needs.
function room(changes: Partial<Room>): Room {
  return {
    number: '101',
    floor: 1,
    status: 'dirty',
    dirtySince: minutesAgo(10),
    arrivalTime: null,
    vip: false,
    assignee: null,
    priorityOverride: null,
    ...changes,
  }
}

const score = (r: Room) => scoreRoom(r, now).score
// Room numbers from the highest score to the lowest.
const ranked = (rooms: Room[]) => [...rooms].sort((a, b) => score(b) - score(a)).map((r) => r.number)

describe('scoreRoom', () => {
  it('ranks a guest arriving soon above a room that has been dirty for hours', () => {
    const arrivingSoon = room({ number: 'soon', arrivalTime: at(10, 30), dirtySince: minutesAgo(5) })
    const dirtyLong = room({ number: 'long', dirtySince: minutesAgo(300) })
    expect(ranked([dirtyLong, arrivingSoon])).toEqual(['soon', 'long'])
  })

  it('boosts an arrival that has passed most, then within 2 hours, then within 4', () => {
    const passed = room({ number: 'passed', arrivalTime: at(8, 30) })
    const within2h = room({ number: '2h', arrivalTime: at(11, 0) })
    const within4h = room({ number: '4h', arrivalTime: at(13, 0) })
    const later = room({ number: 'later', arrivalTime: at(18, 0) })
    expect(ranked([later, within4h, within2h, passed])).toEqual(['passed', '2h', '4h', 'later'])
  })

  it('puts a manager "urgent" room above everything else', () => {
    const urgent = room({ number: 'urgent', priorityOverride: 'urgent', dirtySince: minutesAgo(0) })
    const worstOtherwise = room({ number: 'worst', arrivalTime: at(8, 0), dirtySince: minutesAgo(500), vip: true })
    expect(ranked([worstOtherwise, urgent])).toEqual(['urgent', 'worst'])
  })

  it('sorts a manager "low" room last', () => {
    const low = room({ number: 'low', priorityOverride: 'low', arrivalTime: at(8, 0), dirtySince: minutesAgo(500), vip: true })
    const justDirty = room({ number: 'just dirty', dirtySince: minutesAgo(0) })
    const plain = room({ number: 'plain' })
    expect(ranked([low, justDirty, plain])).toEqual(['plain', 'just dirty', 'low'])
  })

  it('caps the points for being dirty', () => {
    expect(score(room({ dirtySince: minutesAgo(500) }))).toBe(score(room({ dirtySince: minutesAgo(120) })))
  })

  it('explains the score in short reasons', () => {
    const everything = room({ priorityOverride: 'urgent', arrivalTime: at(11, 0), dirtySince: minutesAgo(95), vip: true })
    expect(scoreRoom(everything, now).reasons).toEqual(['Manager: urgent', 'Guest arrives 11:00', 'Dirty 95 min', 'VIP'])
    expect(scoreRoom(room({ arrivalTime: at(8, 30) }), now).reasons).toEqual(['Guest arrived 08:30', 'Dirty 10 min'])
  })
})

describe('isOverdue', () => {
  it('is overdue after more than 120 minutes dirty', () => {
    expect(isOverdue(room({ dirtySince: minutesAgo(120) }), now)).toBe(false)
    expect(isOverdue(room({ dirtySince: minutesAgo(121) }), now)).toBe(true)
  })

  it('is overdue when a guest arrives in under 60 minutes and the room is not ready', () => {
    expect(isOverdue(room({ arrivalTime: at(10, 0) }), now)).toBe(false) // exactly 60 minutes away
    expect(isOverdue(room({ arrivalTime: at(9, 59) }), now)).toBe(true)
    expect(isOverdue(room({ arrivalTime: at(8, 30) }), now)).toBe(true) // the guest is already due
    expect(isOverdue(room({ status: 'ready', dirtySince: null, arrivalTime: at(9, 30) }), now)).toBe(false)
  })
})
