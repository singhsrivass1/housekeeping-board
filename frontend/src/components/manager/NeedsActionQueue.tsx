import { memo, type Dispatch } from 'react'
import type { QueueRow } from '../../manager/selectors'
import type { ManagerAction } from '../../manager/state'
import type { Cleaner } from '../../manager/types'
import { AssignSelect, OverrideSelect, ReasonChips, StatusChip } from './controls'

// The "Needs action" queue: one table row per room that needs action, already ranked and filtered.
// memo: skip re-rendering the 150 rows when none of these props changed (e.g. a room's details open).
export const NeedsActionQueue = memo(function NeedsActionQueue({ rows, cleaners, dispatch, notify }: {
  rows: QueueRow[]
  cleaners: Cleaner[]
  dispatch: Dispatch<ManagerAction>
  notify: (message: string) => void
}) {
  if (rows.length === 0) {
    return <p className="rounded-xl border border-gray-200 bg-white p-6 text-gray-600">No rooms match these filters.</p>
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Rooms that need action, most urgent first</caption>
        <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
          <tr>
            <th scope="col" className="px-3 py-2 font-semibold">Room</th>
            <th scope="col" className="px-3 py-2 font-semibold">Why</th>
            <th scope="col" className="px-3 py-2 font-semibold">Cleaner</th>
            <th scope="col" className="px-3 py-2 font-semibold">Override</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map(({ room, reasons, overdue, lateCheckout }) => (
            <tr key={room.number}>
              <td className="px-3 py-2 align-top">
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'openRoom', room: room.number })}
                  className="min-h-9 text-base font-semibold tabular-nums text-accent underline-offset-4 hover:underline pointer-coarse:min-h-11"
                  aria-label={`Room ${room.number} details`}
                >
                  {room.number}
                </button>
                <span className="flex items-center gap-1.5 whitespace-nowrap text-xs text-gray-600">
                  Floor {room.floor} <StatusChip status={room.status} />
                </span>
              </td>
              <td className="px-3 py-2 align-top">
                <ReasonChips reasons={reasons} overdue={overdue} />
              </td>
              <td className="px-3 py-2 align-top">
                {/* Nobody can clean a room with a guest still in it, so there's no one to assign yet. */}
                {lateCheckout ? (
                  <span className="text-sm text-gray-600">Still occupied</span>
                ) : (
                  <AssignSelect room={room} cleaners={cleaners} dispatch={dispatch} notify={notify} />
                )}
              </td>
              <td className="px-3 py-2 align-top">
                <OverrideSelect room={room} dispatch={dispatch} notify={notify} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
})
