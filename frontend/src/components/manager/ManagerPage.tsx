import { useMemo, useReducer } from 'react'
import { cleanerWorkload, suggestCleanNext } from '../../manager/assign'
import { nineAm } from '../../manager/mockData'
import { clock } from '../../manager/priority'
import {
  countRooms,
  hasFilters,
  isCountOn,
  matchesFilters,
  matchingRooms,
  overdueRooms,
  rankQueue,
  roomsByFloor,
  type QueueRow,
} from '../../manager/selectors'
import { createInitialState, managerReducer, type CountKey, type ManagerState } from '../../manager/state'
import { Link } from '../ui'
import { CleanerCards } from './CleanerCards'
import { FilterBar } from './FilterBar'
import { FloorGrid } from './FloorGrid'
import { NeedsActionQueue } from './NeedsActionQueue'
import { RoomDetails } from './RoomDetails'

const COUNTS: { key: CountKey; label: string }[] = [
  { key: 'dirty', label: 'Dirty' },
  { key: 'cleaning', label: 'Cleaning' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'arrivingSoon', label: 'Arriving in 2h, not ready' },
]
const TABS: { key: ManagerState['tab']; label: string }[] = [
  { key: 'queue', label: 'Needs action' },
  { key: 'floors', label: 'Floor grid' },
]

// Runs once, when the page opens. The page's fixed "now" is 09:00 today; this is the only place
// the clock is read, the logic never does.
function startState(): ManagerState {
  return createInitialState(nineAm(new Date()))
}

// The manager dashboard: counts, filters, the ranked queue or floor grid, and the cleaners.
// The page only lays things out; the state and every rule live in src/manager/.
export function ManagerPage({ showToast }: { showToast: (message: string) => void }) {
  const [state, dispatch] = useReducer(managerReducer, undefined, startState)
  const { now, rooms, cleaners, filters } = state

  // Worked out again only when what they depend on changes: typing in the search box re-filters,
  // but doesn't re-score the rooms or redo the suggestions.
  const counts = useMemo(() => countRooms(rooms, now), [rooms, now])
  const queue = useMemo(() => rankQueue(rooms, now), [rooms, now])
  const rowByNumber = useMemo(() => new Map<string, QueueRow>(queue.map((row) => [row.room.number, row])), [queue])
  const shownQueue = useMemo(() => queue.filter((row) => matchesFilters(row.room, filters, now)), [queue, filters, now])
  const floors = useMemo(() => roomsByFloor(rooms), [rooms])
  const overdue = useMemo(() => overdueRooms(rooms, now), [rooms, now])
  const matching = useMemo(() => matchingRooms(rooms, filters, now), [rooms, filters, now])
  const workload = useMemo(() => cleanerWorkload(rooms, cleaners), [rooms, cleaners])
  const plan = useMemo(() => suggestCleanNext(rooms, cleaners, now), [rooms, cleaners, now])

  const openRoom = rooms.find((room) => room.number === state.openRoom) ?? null

  return (
    <>
      <div className="mx-auto max-w-screen-2xl px-4 pb-16 lg:px-6">
        <header className="flex flex-wrap items-center justify-between gap-4 py-5">
          <div>
            <h1 className="text-xl font-semibold">Manager dashboard</h1>
            <p className="mt-1 text-sm text-gray-600">
              As of {clock(now.toISOString())} · demo data for {rooms.length} rooms; changes stay in this tab
            </p>
          </div>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium"
          >
            Back to board
          </Link>
        </header>

        {/* The counts are for the whole hotel; clicking one turns its filter on or off. */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {COUNTS.map(({ key, label }) => {
            const on = isCountOn(filters, key)
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={() => dispatch({ type: 'toggleCount', count: key })}
                className={`rounded-xl border bg-white px-4 py-3 text-left ${
                  on ? 'border-accent ring-2 ring-accent' : 'border-gray-200 hover:border-gray-400'
                }`}
              >
                <span className={`block text-3xl font-semibold tabular-nums ${key === 'overdue' ? 'text-red-700' : ''}`}>
                  {counts[key]}
                </span>
                <span className="text-sm text-gray-600">{label}</span>
              </button>
            )
          })}
        </div>

        <FilterBar filters={filters} cleaners={cleaners} dispatch={dispatch} />

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px] xl:grid-cols-[minmax(0,1fr)_360px]">
          <main>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div role="group" aria-label="View" className="inline-flex rounded-lg border border-gray-300 bg-white p-0.5">
                {TABS.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={state.tab === tab.key}
                    onClick={() => dispatch({ type: 'setTab', tab: tab.key })}
                    className={`min-h-9 rounded-md px-3 text-sm font-medium pointer-coarse:min-h-11 ${
                      state.tab === tab.key ? 'bg-accent text-white' : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <p aria-live="polite" className="text-sm text-gray-600">
                {state.tab === 'queue'
                  ? `${shownQueue.length} of ${queue.length} rooms, most urgent first`
                  : `${matching.size} of ${rooms.length} rooms match`}
              </p>
            </div>

            {state.tab === 'queue' ? (
              <NeedsActionQueue rows={shownQueue} cleaners={cleaners} dispatch={dispatch} notify={showToast} />
            ) : (
              <FloorGrid
                floors={floors}
                overdue={overdue}
                matching={matching}
                filtered={hasFilters(filters)}
                dispatch={dispatch}
              />
            )}
          </main>

          <aside aria-labelledby="cleaners-heading">
            <CleanerCards
              cleaners={cleaners}
              workload={workload}
              plan={plan}
              rowByNumber={rowByNumber}
              dispatch={dispatch}
              notify={showToast}
            />
          </aside>
        </div>
      </div>

      {openRoom && (
        <RoomDetails
          key={openRoom.number}
          room={openRoom}
          row={rowByNumber.get(openRoom.number) ?? null}
          cleaners={cleaners}
          dispatch={dispatch}
          notify={showToast}
        />
      )}
    </>
  )
}
