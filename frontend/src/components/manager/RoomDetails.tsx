import { useEffect, useRef, type Dispatch } from 'react'
import { clock } from '../../manager/priority'
import { cleanerName, type QueueRow } from '../../manager/selectors'
import type { ManagerAction } from '../../manager/state'
import type { Cleaner, Room } from '../../manager/types'
import { Button } from '../ui'
import { AssignSelect, OverrideSelect, ReasonChips, StatusChip } from './controls'

// A room's details in a modal dialog. `row` is its place in the queue (null when the room isn't
// in it); only queued rooms get the override control, and only cleanable ones the cleaner control.
export function RoomDetails({ room, row, cleaners, dispatch, notify }: {
  room: Room
  row: QueueRow | null
  cleaners: Cleaner[]
  dispatch: Dispatch<ManagerAction>
  notify: (message: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)

  // A native modal dialog: the browser keeps focus inside it, closes it on Escape, makes the page
  // behind it inert, and puts focus back where it was when it closes.
  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  const close = () => dialog.current?.close() // fires onClose, which clears openRoom

  return (
    <dialog
      ref={dialog}
      aria-labelledby="room-details-title"
      onClose={() => dispatch({ type: 'openRoom', room: null })}
      // A click on the dimmed backdrop (outside the content) closes it too.
      onClick={(event) => event.target === event.currentTarget && close()}
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-2xl bg-white p-0 text-gray-900 shadow-xl backdrop:bg-black/40"
    >
      <div className="space-y-4 p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="room-details-title" className="text-2xl font-semibold tabular-nums">
              Room {room.number}
            </h2>
            <p className="text-sm text-gray-600">Floor {room.floor}</p>
          </div>
          <Button onClick={close} autoFocus>
            Close
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusChip status={room.status} />
          {room.vip && <span className="rounded-full bg-purple-100 px-2 py-0.5 text-xs font-medium text-purple-800">VIP</span>}
        </div>

        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-gray-600">Dirty since</dt>
          <dd>{room.dirtySince ? clock(room.dirtySince) : '—'}</dd>
          <dt className="text-gray-600">Guest arrives</dt>
          <dd>{room.arrivalTime ? clock(room.arrivalTime) : 'No arrival today'}</dd>
          {row ? (
            <>
              <dt className="text-gray-600">Priority score</dt>
              <dd className="tabular-nums">{row.score}</dd>
            </>
          ) : (
            <>
              <dt className="text-gray-600">Cleaned today by</dt>
              <dd>{room.status === 'ready' && room.assignee ? cleanerName(cleaners, room.assignee) : '—'}</dd>
            </>
          )}
        </dl>

        {row && (
          <>
            <div>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-600">Why</h3>
              <ReasonChips reasons={row.reasons} overdue={row.overdue} />
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="flex flex-col gap-1">
                <span className="font-medium text-gray-700">Cleaner</span>
                {row.lateCheckout ? (
                  <span className="text-gray-600">Still occupied</span>
                ) : (
                  <AssignSelect room={room} cleaners={cleaners} dispatch={dispatch} notify={notify} />
                )}
              </div>
              <div className="flex flex-col gap-1">
                <span className="font-medium text-gray-700">Override</span>
                <OverrideSelect room={room} dispatch={dispatch} notify={notify} />
              </div>
            </div>
          </>
        )}
      </div>
    </dialog>
  )
}
