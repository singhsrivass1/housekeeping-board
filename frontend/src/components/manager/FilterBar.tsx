import type { Dispatch, ReactNode } from 'react'
import { FLOORS } from '../../manager/mockData'
import { hasFilters } from '../../manager/selectors'
import { UNASSIGNED, type Filters, type ManagerAction } from '../../manager/state'
import type { Cleaner, RoomStatus } from '../../manager/types'
import { Button } from '../ui'
import { SELECT_CLASS } from './controls'

const FLOOR_NUMBERS = Array.from({ length: FLOORS }, (_, i) => i + 1)
const STATUS_LABELS: Record<RoomStatus, string> = { occupied: 'Occupied', dirty: 'Dirty', cleaning: 'Cleaning', ready: 'Ready' }

// Search and filters. They narrow the queue and fade the floor grid; the counts stay hotel-wide.
export function FilterBar({ filters, cleaners, dispatch }: {
  filters: Filters
  cleaners: Cleaner[]
  dispatch: Dispatch<ManagerAction>
}) {
  const set = (changes: Partial<Filters>) => dispatch({ type: 'setFilters', filters: changes })

  return (
    <div role="search" className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-white p-3">
      <Field id="filter-room" label="Room number">
        <input
          id="filter-room"
          type="search"
          inputMode="numeric"
          placeholder="e.g. 1205"
          value={filters.search}
          onChange={(event) => set({ search: event.target.value })}
          className={`${SELECT_CLASS} w-32`}
        />
      </Field>
      <Field id="filter-floor" label="Floor">
        <select
          id="filter-floor"
          value={filters.floor ?? ''}
          onChange={(event) => set({ floor: event.target.value === '' ? null : Number(event.target.value) })}
          className={SELECT_CLASS}
        >
          <option value="">All floors</option>
          {FLOOR_NUMBERS.map((floor) => (
            <option key={floor} value={floor}>
              Floor {floor}
            </option>
          ))}
        </select>
      </Field>
      <Field id="filter-status" label="Status">
        <select
          id="filter-status"
          value={filters.status ?? ''}
          onChange={(event) => set({ status: event.target.value === '' ? null : (event.target.value as RoomStatus) })}
          className={SELECT_CLASS}
        >
          <option value="">Any status</option>
          {Object.entries(STATUS_LABELS).map(([status, label]) => (
            <option key={status} value={status}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Field id="filter-cleaner" label="Cleaner">
        <select
          id="filter-cleaner"
          value={filters.cleaner ?? ''}
          onChange={(event) => set({ cleaner: event.target.value === '' ? null : event.target.value })}
          className={SELECT_CLASS}
        >
          <option value="">Anyone</option>
          <option value={UNASSIGNED}>Unassigned</option>
          {cleaners.map((cleaner) => (
            <option key={cleaner.id} value={cleaner.id}>
              {cleaner.name}
            </option>
          ))}
        </select>
      </Field>
      <label className="flex min-h-9 items-center gap-2 text-sm font-medium text-gray-700 pointer-coarse:min-h-11">
        <input
          type="checkbox"
          checked={filters.overdueOnly}
          onChange={(event) => set({ overdueOnly: event.target.checked })}
          className="size-4 accent-accent"
        />
        Overdue only
      </label>
      {hasFilters(filters) && (
        <Button onClick={() => dispatch({ type: 'clearFilters' })} className="text-sm">
          Clear filters
        </Button>
      )}
    </div>
  )
}

// A label above its control. The label points at the control's id, so the control's name is
// just the label text (not the label plus the chosen option).
function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-gray-700">
        {label}
      </label>
      {children}
    </div>
  )
}
