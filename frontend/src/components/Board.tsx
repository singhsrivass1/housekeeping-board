import { useState } from 'react'
import { api } from '../api'
import type { Room, RoomStatus } from '../types'
import { usePoll } from '../usePoll'
import { RoomSheet } from './RoomSheet'
import { ArrivingBadge, ErrorMessage, Link, Skeleton, StatusChip } from './ui'

const HOTEL_NAME = 'Seaside Hotel'
const HEADER_LINK =
  'inline-flex min-h-11 items-center justify-center rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium'

// Sections in the order staff work through them.
const SECTIONS: { status: RoomStatus; title: string; empty: string }[] = [
  { status: 'dirty', title: 'Dirty', empty: 'No rooms need cleaning.' },
  { status: 'ready', title: 'Ready', empty: 'No rooms are ready right now.' },
  { status: 'occupied', title: 'Occupied', empty: 'No rooms are occupied.' },
]

// Everything the board needs, in one go. All guest requests are loaded so the
// room sheet can quote the guest next to the tasks their request created.
async function loadBoard() {
  const [rooms, requests] = await Promise.all([api.getRooms(), api.getRequests()])
  return { rooms, requests }
}

export function Board({ showToast }: { showToast: (message: string) => void }) {
  const { data, error, isLoading, reload } = usePoll(loadBoard, 10_000)
  const [openRoom, setOpenRoom] = useState<string | null>(null)

  const rooms = data?.rooms ?? []
  const selected = rooms.find((room) => room.number === openRoom) ?? null
  const toClean = rooms.filter((room) => room.status === 'dirty').length
  const arriving = rooms.filter((room) => room.arriving_today).length
  const toReview = data?.requests.filter((request) => request.status === 'needs_review').length ?? 0

  return (
    <>
      {/* While the room sheet is open, the board behind it can't be clicked or focused. */}
      <div inert={selected !== null} className="mx-auto max-w-5xl px-4 pb-16">
        <header className="flex items-start justify-between gap-4 py-6">
          <div>
            <h1 className="text-xl font-semibold">{HOTEL_NAME}</h1>
            <p className="mt-1 text-gray-600">
              {data ? `${toClean} to clean · ${arriving} arriving today` : 'Loading…'}
            </p>
          </div>
          <nav className="flex shrink-0 flex-col gap-2">
            <Link to="/review" className={HEADER_LINK}>
              Review
              {/* The count badge only appears when something is waiting. */}
              {toReview > 0 && (
                <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-white">
                  {toReview}
                  <span className="sr-only"> waiting</span>
                </span>
              )}
            </Link>
            <Link to="/request" className={HEADER_LINK}>
              Guest request
            </Link>
            <Link to="/manager" className={HEADER_LINK}>
              Manager view
            </Link>
          </nav>
        </header>

        {toReview > 0 && (
          <Link
            to="/review"
            className="mb-6 flex min-h-11 items-center justify-between rounded-xl bg-accent-soft px-4 py-3 font-medium text-accent"
          >
            <span>
              {toReview} guest {toReview === 1 ? 'request needs' : 'requests need'} review
            </span>
            <span aria-hidden="true">→</span>
          </Link>
        )}

        <main>
          {isLoading && (
            <Skeleton count={6} boxClassName="h-28" layoutClassName="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" />
          )}
          {error && (
            <div className="mb-6">
              <ErrorMessage message={data ? `${error} Showing the last loaded state.` : error} onRetry={reload} />
            </div>
          )}
          {data &&
            SECTIONS.map((section) => (
              <RoomSection
                key={section.status}
                title={section.title}
                empty={section.empty}
                rooms={rooms.filter((room) => room.status === section.status)}
                onOpen={setOpenRoom}
              />
            ))}
        </main>
      </div>

      {selected && (
        <RoomSheet
          key={selected.number}
          room={selected}
          requests={data?.requests ?? []}
          onClose={() => setOpenRoom(null)}
          onChanged={reload}
          showToast={showToast}
        />
      )}
    </>
  )
}

function RoomSection({ title, empty, rooms, onOpen }: {
  title: string
  empty: string
  rooms: Room[]
  onOpen: (number: string) => void
}) {
  const headingId = `section-${title.toLowerCase()}`
  return (
    <section aria-labelledby={headingId} className="mb-8">
      <h2 id={headingId} className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-gray-600">
        {title}
        <span className="rounded-full bg-gray-200 px-2 text-gray-800">{rooms.length}</span>
      </h2>
      {/* The API lists arriving-today rooms first, then by number; filtering keeps that order. */}
      {rooms.length === 0 ? (
        <p className="text-gray-600">{empty}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {rooms.map((room) => (
            <li key={room.number}>
              <RoomCard room={room} onOpen={() => onOpen(room.number)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// The whole card is one button, so it's an easy target on a phone.
function RoomCard({ room, onOpen }: { room: Room; onOpen: () => void }) {
  const guestRequests = room.open_tasks.filter((task) => task.source === 'guest_ai').length
  return (
    <button
      type="button"
      data-room={room.number}
      onClick={onOpen}
      className="flex min-h-11 w-full flex-col gap-2 rounded-xl border border-gray-200 bg-white p-4 text-left hover:border-gray-400"
    >
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-3xl font-semibold tabular-nums">{room.number}</span>
        <StatusChip status={room.status} />
      </span>
      <span className="text-sm text-gray-600">{room.assignee ?? 'Unassigned'}</span>
      {(room.arriving_today || guestRequests > 0) && (
        <span className="flex flex-wrap gap-1.5">
          {room.arriving_today && <ArrivingBadge />}
          {guestRequests > 0 && (
            <span className="rounded-md bg-gray-100 px-2 py-0.5 text-sm text-gray-700">
              {guestRequests} guest {guestRequests === 1 ? 'request' : 'requests'}
            </span>
          )}
        </span>
      )}
    </button>
  )
}
