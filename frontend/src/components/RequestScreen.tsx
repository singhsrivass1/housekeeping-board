import { useState, type FormEvent } from 'react'
import { api, errorMessage } from '../api'
import type { GuestRequest } from '../types'
import { usePoll } from '../usePoll'
import { Button, ErrorMessage, InlineError, Link, Skeleton } from './ui'

const MAX_LENGTH = 500 // the backend's limit

// What happened to the request, in plain words.
function outcome(request: GuestRequest): string {
  if (request.status === 'processed') {
    const room = request.tasks[0]?.room_number ?? request.room_number
    return `Added to room ${room}: ${request.tasks.map((task) => task.description).join(', ')}`
  }
  return `Sent to staff for review: ${request.review_reason}`
}

export function RequestScreen() {
  const rooms = usePoll(api.getRooms) // loaded once
  const [room, setRoom] = useState('')
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<GuestRequest | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSending(true)
    setError(null)
    try {
      setResult(await api.submitRequest(text, room))
      setText('')
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setSending(false)
    }
  }

  const sortedRooms = [...(rooms.data ?? [])].sort((a, b) => a.number.localeCompare(b.number))

  return (
    <main className="mx-auto max-w-lg px-4 pb-16">
      <header className="py-6">
        <Link to="/">← Board</Link>
        <h1 className="mt-4 text-xl font-semibold">Ask housekeeping</h1>
        <p className="mt-1 text-gray-600">Tell us what you need and we'll pass it on.</p>
      </header>

      {/* Always present, so screen readers announce the outcome when it appears. */}
      <div aria-live="polite">
        {result && (
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <p className="font-medium">{outcome(result)}</p>
            <Button className="mt-4" onClick={() => setResult(null)}>
              Send another request
            </Button>
          </div>
        )}
      </div>

      {!result && rooms.isLoading && <Skeleton count={2} boxClassName="h-12" />}
      {!result && rooms.error && <ErrorMessage message={rooms.error} onRetry={rooms.reload} />}
      {!result && rooms.data && (
        <form onSubmit={submit} className="space-y-5">
          <div>
            <label htmlFor="room" className="block font-medium">
              Your room
            </label>
            <select
              id="room"
              required
              value={room}
              onChange={(event) => setRoom(event.target.value)}
              className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3"
            >
              <option value="" disabled>
                Choose your room
              </option>
              {sortedRooms.map((r) => (
                <option key={r.number} value={r.number}>
                  Room {r.number}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="text" className="block font-medium">
              What can we do for you?
            </label>
            <textarea
              id="text"
              required
              rows={5}
              maxLength={MAX_LENGTH}
              value={text}
              onChange={(event) => setText(event.target.value)}
              aria-describedby="text-count"
              placeholder="For example: extra towels, please"
              className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-3"
            />
            <p id="text-count" className="mt-1 text-right text-sm text-gray-600">
              {text.length}/{MAX_LENGTH}
            </p>
          </div>
          <div>
            <Button
              type="submit"
              variant="primary"
              className="w-full"
              pending={sending}
              pendingLabel="Sending…"
              disabled={room === '' || text.trim() === ''}
            >
              Send request
            </Button>
            <InlineError message={error} />
          </div>
        </form>
      )}
    </main>
  )
}
