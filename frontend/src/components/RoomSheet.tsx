import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, errorMessage } from '../api'
import { KIND_LABELS, type GuestRequest, type Room, type Task } from '../types'
import { usePoll } from '../usePoll'
import { ArrivingBadge, Button, InlineError, StatusChip } from './ui'

type Props = {
  room: Room
  requests: GuestRequest[] // all guest requests, to quote the guest next to their tasks
  onClose: () => void
  onChanged: () => Promise<void> // reloads the board
  showToast: (message: string) => void
}

// The room's one main action, decided by its status.
function mainAction(room: Room, cleaningTask: Task | undefined) {
  if (room.status === 'occupied') {
    return { label: 'Check out', working: 'Checking out…', done: `Room ${room.number} checked out.`, work: () => api.checkOut(room.number) }
  }
  if (room.status === 'ready') {
    return { label: 'Check in', working: 'Checking in…', done: `Room ${room.number} checked in.`, work: () => api.checkIn(room.number) }
  }
  // Dirty: completing the cleaning task makes the room ready.
  const work = cleaningTask ? () => api.completeTask(cleaningTask.id) : null
  return { label: 'Mark cleaned', working: 'Saving…', done: `Room ${room.number} is clean and ready.`, work }
}

// Groups tasks by the guest request they came from (null: not from a guest).
function groupByRequest(tasks: Task[]): [number | null, Task[]][] {
  const groups = new Map<number | null, Task[]>()
  for (const task of tasks) {
    groups.set(task.request_id, [...(groups.get(task.request_id) ?? []), task])
  }
  return [...groups.entries()]
}

export function RoomSheet({ room, requests, onClose, onChanged, showToast }: Props) {
  const staff = usePoll(api.getStaff) // the team's names, for quick picks
  const [pending, setPending] = useState<string | null>(null) // the action running right now
  const [error, setError] = useState<{ action: string; message: string } | null>(null)
  const [name, setName] = useState('')
  const panel = useRef<HTMLDivElement>(null)

  // On open: move focus into the sheet and stop the page behind it from scrolling.
  // On close: give focus back to this room's card. It's found by room number because
  // the card may have moved to another section while the sheet was open.
  useEffect(() => {
    panel.current?.focus()
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
      document.querySelector<HTMLElement>(`[data-room="${room.number}"]`)?.focus()
    }
  }, [room.number])

  // Escape closes the sheet, wherever focus is.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  // Runs one action: shows it as pending, refreshes the board, then confirms with a toast.
  async function run(action: string, work: () => Promise<unknown>, done: string): Promise<boolean> {
    setPending(action)
    setError(null)
    try {
      await work()
      await onChanged()
      showToast(done)
      return true
    } catch (caught) {
      setError({ action, message: errorMessage(caught) })
      await onChanged() // the room may have changed elsewhere: show its real state next to the error
      return false
    } finally {
      setPending(null)
      // A button that gets disabled (or disappears) drops focus to the page; keep focus in the sheet.
      if (!panel.current?.contains(document.activeElement)) panel.current?.focus()
    }
  }

  async function assign(cleaner: string) {
    const done = await run('assign', () => api.assign(room.number, cleaner), `${cleaner.trim()} assigned to room ${room.number}.`)
    if (done) setName('')
  }

  function onSubmitName(event: FormEvent) {
    event.preventDefault()
    assign(name)
  }

  const errorFor = (action: string) => (error?.action === action ? error.message : null)
  const busy = pending !== null
  const cleaningTask = room.open_tasks.find((task) => task.kind === 'cleaning')
  const main = mainAction(room, cleaningTask)
  // A dirty room's cleaning task is what "Mark cleaned" completes, so it isn't listed again.
  const tasks = room.status === 'dirty' ? room.open_tasks.filter((task) => task !== cleaningTask) : room.open_tasks
  const names = staff.data ?? []

  return (
    // Clicking the dimmed backdrop closes the sheet; clicks inside the panel don't.
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-gray-900/40" onClick={onClose}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl focus:outline-none"
        style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }} // clear of the home bar
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="sheet-title" className="text-3xl font-semibold tabular-nums">
              Room {room.number}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StatusChip status={room.status} />
              {room.arriving_today && <ArrivingBadge />}
            </div>
            <p className="mt-2 text-gray-600">{room.assignee ? `Assigned to ${room.assignee}` : 'No cleaner assigned'}</p>
          </div>
          <Button onClick={onClose}>Close</Button>
        </div>

        <div className="mt-5">
          <Button
            variant="primary"
            className="w-full"
            pending={pending === 'main'}
            pendingLabel={main.working}
            disabled={busy || main.work === null}
            onClick={() => main.work && run('main', main.work, main.done)}
          >
            {main.label}
          </Button>
          <InlineError message={errorFor('main')} />
        </div>

        <section aria-labelledby="sheet-tasks" className="mt-6">
          <h3 id="sheet-tasks" className="text-sm font-semibold uppercase tracking-wide text-gray-600">
            Open tasks
          </h3>
          {tasks.length === 0 && <p className="mt-2 text-gray-600">No open tasks.</p>}
          {groupByRequest(tasks).map(([requestId, group]) => (
            <div key={requestId ?? 'none'} className="mt-3">
              {requestId !== null && (
                <p className="text-sm text-gray-600">
                  Guest asked: “{requests.find((request) => request.id === requestId)?.text}”
                </p>
              )}
              <ul className="divide-y divide-gray-100">
                {group.map((task) => (
                  <li key={task.id} className="py-2">
                    <div className="flex items-center justify-between gap-3">
                      <p>
                        <span className="block text-sm text-gray-600">{KIND_LABELS[task.kind]}</span>
                        {task.description}
                      </p>
                      <Button
                        aria-label={`Mark "${task.description}" done`}
                        pending={pending === `task-${task.id}`}
                        pendingLabel="Saving…"
                        disabled={busy}
                        onClick={() => run(`task-${task.id}`, () => api.completeTask(task.id), `Done: ${task.description}`)}
                      >
                        Done
                      </Button>
                    </div>
                    <InlineError message={errorFor(`task-${task.id}`)} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        <form onSubmit={onSubmitName} className="mt-6">
          <label htmlFor="cleaner" className="text-sm font-semibold uppercase tracking-wide text-gray-600">
            Assign cleaner
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="cleaner"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Name"
              autoComplete="off"
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-gray-300 px-3"
            />
            <Button type="submit" pending={pending === 'assign'} pendingLabel="Saving…" disabled={busy || name.trim() === ''}>
              Assign
            </Button>
          </div>
          {names.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {names.map((known) => (
                <button
                  key={known}
                  type="button"
                  aria-label={`Assign ${known}`}
                  disabled={busy || known === room.assignee}
                  onClick={() => assign(known)}
                  className="min-h-11 rounded-full border border-gray-300 px-4 text-sm hover:bg-gray-50 disabled:opacity-60"
                >
                  {known}
                </button>
              ))}
            </div>
          )}
          <InlineError message={errorFor('assign')} />
        </form>
      </div>
    </div>
  )
}
