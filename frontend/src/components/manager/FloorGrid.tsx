import { Fragment, memo, type Dispatch, type KeyboardEvent } from 'react'
import { ROOMS_PER_FLOOR } from '../../manager/mockData'
import type { ManagerAction } from '../../manager/state'
import type { Room, RoomStatus } from '../../manager/types'

const TILE_STYLES: Record<RoomStatus, string> = {
  occupied: 'bg-gray-300',
  dirty: 'bg-amber-400',
  cleaning: 'bg-sky-500',
  ready: 'bg-green-500',
}
const STATUSES: RoomStatus[] = ['occupied', 'dirty', 'cleaning', 'ready']

// Arrow keys move between tiles: one tile sideways, or one floor up or down.
const ARROW_STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -ROOMS_PER_FLOOR,
  ArrowDown: ROOMS_PER_FLOOR,
}

// Every room as a small coloured tile, one row per floor. Rooms outside the filters fade out.
// memo: skip re-rendering the 500 tiles when none of these props changed.
export const FloorGrid = memo(function FloorGrid({ floors, overdue, matching, filtered, dispatch }: {
  floors: { floor: number; rooms: Room[] }[]
  overdue: Set<string>
  matching: Set<string>
  filtered: boolean // whether any filter is on
  dispatch: Dispatch<ManagerAction>
}) {
  // Only the first tile is a Tab stop (500 would be too many); the arrow keys do the rest.
  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    const step = ARROW_STEPS[event.key]
    if (step === undefined) return
    const tiles = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')]
    const next = tiles[tiles.indexOf(document.activeElement as HTMLButtonElement) + step]
    if (next) {
      event.preventDefault()
      next.focus()
    }
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3">
      <div
        role="group"
        aria-label="Floor grid, top floor first"
        onKeyDown={moveFocus}
        className="grid grid-cols-[2rem_repeat(25,minmax(0,1fr))] gap-0.5 sm:gap-1"
      >
        {/* Column numbers: the room's position on its floor. */}
        <span aria-hidden="true" />
        {Array.from({ length: ROOMS_PER_FLOOR }, (_, i) => (
          <span key={i} aria-hidden="true" className="text-center text-[10px] text-gray-500 tabular-nums">
            {i + 1}
          </span>
        ))}

        {floors.map(({ floor, rooms }, floorIndex) => (
          <Fragment key={floor}>
            <span className="self-center pr-1 text-right text-xs font-medium text-gray-600 tabular-nums">
              <span className="sr-only">Floor </span>
              {floor}
            </span>
            {rooms.map((room, i) => {
              const label = `Room ${room.number}, ${room.status}${overdue.has(room.number) ? ', overdue' : ''}`
              const shown = matching.has(room.number)
              return (
                <button
                  key={room.number}
                  type="button"
                  tabIndex={floorIndex === 0 && i === 0 ? 0 : -1}
                  aria-label={shown ? label : `${label} (outside the filters)`}
                  title={label}
                  onClick={() => dispatch({ type: 'openRoom', room: room.number })}
                  className={`aspect-square w-full rounded-sm ${TILE_STYLES[room.status]} ${
                    overdue.has(room.number) ? 'ring-2 ring-red-600 ring-offset-1' : ''
                  } ${shown ? 'hover:brightness-90' : 'opacity-20'}`}
                />
              )
            })}
          </Fragment>
        ))}
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-700">
        {STATUSES.map((status) => (
          <li key={status} className="flex items-center gap-1.5 capitalize">
            <span aria-hidden="true" className={`size-3.5 rounded-sm ${TILE_STYLES[status]}`} />
            {status}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-3.5 rounded-sm bg-white ring-2 ring-red-600" />
          Overdue
        </li>
        {filtered && (
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-3.5 rounded-sm bg-gray-300 opacity-20" />
            Outside the filters
          </li>
        )}
      </ul>
      <p className="mt-1 text-xs text-gray-500">Click a room for details. Keyboard: Tab into the grid, then use the arrow keys.</p>
    </div>
  )
})
