import type { Dispatch } from 'react'
import { cleanerName } from '../../manager/selectors'
import type { ManagerAction } from '../../manager/state'
import type { Cleaner, Room, RoomStatus } from '../../manager/types'

// Small pieces shared by the manager page's queue, cleaner cards and room details.

// The board's tints, plus blue for "cleaning".
const STATUS_STYLES: Record<RoomStatus, string> = {
  occupied: 'bg-gray-100 text-gray-700',
  dirty: 'bg-amber-100 text-amber-900',
  cleaning: 'bg-sky-100 text-sky-900',
  ready: 'bg-green-100 text-green-800',
}

// Compact on desktop, finger-sized (44px) on touch screens.
export const SELECT_CLASS =
  'min-h-9 rounded-lg border border-gray-300 bg-white px-2 text-sm pointer-coarse:min-h-11'

export function StatusChip({ status }: { status: RoomStatus }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLES[status]}`}>
      {status}
    </span>
  )
}

// The reasons behind a room's score as small chips, with a red "Overdue" first when it applies.
export function ReasonChips({ reasons, overdue }: { reasons: string[]; overdue: boolean }) {
  return (
    <span className="flex flex-wrap gap-1">
      {overdue && <span className="rounded-md bg-red-100 px-1.5 py-0.5 text-xs font-semibold text-red-800">Overdue</span>}
      {reasons.map((reason) => (
        <span key={reason} className="rounded-md bg-gray-100 px-1.5 py-0.5 text-xs text-gray-700">
          {reason}
        </span>
      ))}
    </span>
  )
}

interface ControlProps {
  room: Room
  cleaners: Cleaner[]
  dispatch: Dispatch<ManagerAction>
  notify: (message: string) => void
}

// Assign or reassign a room. The list of cleaners, plus "Unassigned".
export function AssignSelect({ room, cleaners, dispatch, notify }: ControlProps) {
  return (
    <select
      aria-label={`Cleaner for room ${room.number}`}
      value={room.assignee ?? ''}
      onChange={(event) => {
        const cleaner = event.target.value === '' ? null : event.target.value
        dispatch({ type: 'assign', room: room.number, cleaner })
        notify(cleaner ? `Room ${room.number} assigned to ${cleanerName(cleaners, cleaner)}.` : `Room ${room.number} unassigned.`)
      }}
      className={SELECT_CLASS}
    >
      <option value="">Unassigned</option>
      {cleaners.map((cleaner) => (
        <option key={cleaner.id} value={cleaner.id}>
          {cleaner.name}
        </option>
      ))}
    </select>
  )
}

// A manager's override: urgent puts the room on top of the queue, low at the bottom.
export function OverrideSelect({ room, dispatch, notify }: Omit<ControlProps, 'cleaners'>) {
  return (
    <select
      aria-label={`Override for room ${room.number}`}
      value={room.priorityOverride ?? ''}
      onChange={(event) => {
        const select = event.currentTarget
        const override = event.target.value === '' ? null : (event.target.value as 'urgent' | 'low')
        dispatch({ type: 'setOverride', room: room.number, override })
        notify(override ? `Room ${room.number} marked ${override}.` : `Room ${room.number}: override removed.`)
        // The queue re-sorts, and moving the row makes the browser drop focus. Once the page has
        // redrawn, focus this select again: it stays with its row, and the page scrolls to it.
        requestAnimationFrame(() => select.focus())
      }}
      className={SELECT_CLASS}
    >
      <option value="">None</option>
      <option value="urgent">Urgent</option>
      <option value="low">Low</option>
    </select>
  )
}
