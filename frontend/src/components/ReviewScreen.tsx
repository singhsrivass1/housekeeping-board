import { useState, type FormEvent } from 'react'
import { api, errorMessage } from '../api'
import { KIND_LABELS, type GuestRequest, type Room, type TaskItem, type TaskKind } from '../types'
import { usePoll } from '../usePoll'
import { Button, ErrorMessage, InlineError, Link, Skeleton } from './ui'

const KINDS: TaskKind[] = ['towels', 'amenity', 'cleaning', 'note', 'other']
const EMPTY_ITEM: TaskItem = { kind: 'towels', description: '' }

async function loadReview() {
  const [requests, rooms] = await Promise.all([api.getRequests('needs_review'), api.getRooms()])
  return { requests, rooms }
}

export function ReviewScreen({ showToast }: { showToast: (message: string) => void }) {
  const { data, error, isLoading, reload } = usePoll(loadReview, 10_000)

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16">
      <header className="py-6">
        <Link to="/">← Board</Link>
        <h1 className="mt-4 text-xl font-semibold">Guest requests to review</h1>
      </header>

      {isLoading && <Skeleton count={2} boxClassName="h-36" />}
      {error && (
        <div className="mb-4">
          <ErrorMessage message={data ? `${error} Showing the last loaded list.` : error} onRetry={reload} />
        </div>
      )}
      {data && data.requests.length === 0 && (
        <p className="text-gray-600">Nothing to review. Requests the AI can't handle safely will appear here.</p>
      )}
      {data && data.requests.length > 0 && (
        <ul className="space-y-4">
          {data.requests.map((request) => (
            <li key={request.id}>
              <ReviewCard request={request} rooms={data.rooms} onDone={reload} showToast={showToast} />
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}

function ReviewCard({ request, rooms, onDone, showToast }: {
  request: GuestRequest
  rooms: Room[]
  onDone: () => Promise<void>
  showToast: (message: string) => void
}) {
  const [adding, setAdding] = useState(false)
  const [room, setRoom] = useState(request.room_number ?? '')
  const [items, setItems] = useState<TaskItem[]>([EMPTY_ITEM])
  const [pending, setPending] = useState<'add' | 'dismiss' | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Runs one action; on success the list reloads and this request leaves it.
  async function run(action: 'add' | 'dismiss', work: () => Promise<unknown>, done: string) {
    setPending(action)
    setError(null)
    try {
      await work()
      await onDone()
      showToast(done)
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setPending(null)
    }
  }

  function updateItem(index: number, change: Partial<TaskItem>) {
    setItems(items.map((item, i) => (i === index ? { ...item, ...change } : item)))
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    const count = `${items.length} ${items.length === 1 ? 'task' : 'tasks'}`
    run('add', () => api.resolveRequest(request.id, room, items), `Added ${count} to room ${room}.`)
  }

  const busy = pending !== null
  const canSave = room !== '' && items.every((item) => item.description.trim() !== '')
  const sortedRooms = [...rooms].sort((a, b) => a.number.localeCompare(b.number))
  const id = `request-${request.id}` // prefix for this card's element ids

  return (
    <article aria-labelledby={`${id}-text`} className="rounded-xl border border-gray-200 bg-white p-4">
      <p id={`${id}-text`} className="text-lg">
        “{request.text}”
      </p>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-gray-600">Room</dt>
        <dd>{request.room_number ?? 'Not selected'}</dd>
        <dt className="text-gray-600">Why</dt>
        {/* "processing" is the backend's marker for a request the AI hasn't answered yet. */}
        <dd>{request.review_reason === 'processing' ? 'AI is still reading this' : request.review_reason}</dd>
        <dt className="text-gray-600">Received</dt>
        <dd>{new Date(request.created_at).toLocaleString()}</dd>
      </dl>

      {!adding && (
        <div className="mt-4 flex gap-2">
          <Button variant="primary" disabled={busy} onClick={() => setAdding(true)}>
            Add tasks
          </Button>
          <Button
            pending={pending === 'dismiss'}
            pendingLabel="Dismissing…"
            disabled={busy}
            onClick={() => run('dismiss', () => api.dismissRequest(request.id), 'Request dismissed.')}
          >
            Dismiss
          </Button>
        </div>
      )}

      {adding && (
        <form onSubmit={onSubmit} className="mt-4 space-y-4 border-t border-gray-100 pt-4">
          <div>
            <label htmlFor={`${id}-room`} className="block text-sm font-medium">
              Room
            </label>
            <select
              id={`${id}-room`}
              value={room}
              onChange={(event) => setRoom(event.target.value)}
              className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3"
            >
              <option value="" disabled>
                Choose a room
              </option>
              {sortedRooms.map((r) => (
                <option key={r.number} value={r.number}>
                  Room {r.number}
                </option>
              ))}
            </select>
          </div>

          {items.map((item, index) => (
            <fieldset key={index} className="rounded-lg border border-gray-200 p-3">
              <legend className="px-1 text-sm font-medium">Task {index + 1}</legend>
              <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
                <div>
                  <label htmlFor={`${id}-kind-${index}`} className="block text-sm text-gray-600">
                    Kind
                  </label>
                  <select
                    id={`${id}-kind-${index}`}
                    value={item.kind}
                    onChange={(event) => updateItem(index, { kind: event.target.value as TaskKind })}
                    className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3"
                  >
                    {KINDS.map((kind) => (
                      <option key={kind} value={kind}>
                        {KIND_LABELS[kind]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor={`${id}-description-${index}`} className="block text-sm text-gray-600">
                    Description
                  </label>
                  <input
                    id={`${id}-description-${index}`}
                    value={item.description}
                    maxLength={200}
                    onChange={(event) => updateItem(index, { description: event.target.value })}
                    className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 px-3"
                  />
                </div>
              </div>
              {items.length > 1 && (
                <button
                  type="button"
                  onClick={() => setItems(items.filter((_, i) => i !== index))}
                  className="mt-2 min-h-11 text-sm font-medium text-accent underline underline-offset-4"
                >
                  Remove task {index + 1}
                </button>
              )}
            </fieldset>
          ))}

          <Button onClick={() => setItems([...items, EMPTY_ITEM])}>+ Add another task</Button>

          <div className="flex gap-2 border-t border-gray-100 pt-4">
            <Button type="submit" variant="primary" pending={pending === 'add'} pendingLabel="Saving…" disabled={busy || !canSave}>
              Create tasks
            </Button>
            <Button disabled={busy} onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      <InlineError message={error} />
    </article>
  )
}
