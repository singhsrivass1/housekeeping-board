import { memo, type Dispatch } from 'react'
import type { Workload } from '../../manager/assign'
import type { QueueRow } from '../../manager/selectors'
import { topSuggestions, type ManagerAction } from '../../manager/state'
import type { Cleaner } from '../../manager/types'
import { Button } from '../ui'

// One card per cleaner: their workload, the next rooms we suggest, and a button to assign those.
// memo: skip re-rendering when none of these props changed.
export const CleanerCards = memo(function CleanerCards({ cleaners, workload, plan, rowByNumber, dispatch, notify }: {
  cleaners: Cleaner[]
  workload: Map<string, Workload>
  plan: Map<string, string[]> // from suggestCleanNext
  rowByNumber: Map<string, QueueRow> // for each suggested room's reasons
  dispatch: Dispatch<ManagerAction>
  notify: (message: string) => void
}) {
  return (
    <>
      <h2 id="cleaners-heading" className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-600">
        Cleaners
      </h2>
      <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-1">
        {cleaners.map((cleaner) => {
          const counts = workload.get(cleaner.id)!
          const next = topSuggestions(plan, cleaner.id)
          return (
            <li key={cleaner.id} className="rounded-xl border border-gray-200 bg-white p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-semibold">{cleaner.name}</h3>
                <span className="text-xs text-gray-600">Floors {cleaner.homeFloors.join(' & ')}</span>
              </div>

              <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
                <Stat label="Assigned" value={counts.assigned} />
                <Stat label="Cleaning" value={counts.inProgress} />
                <Stat label="Done today" value={counts.doneToday} />
              </dl>

              <h4 className="mt-3 text-xs font-semibold uppercase tracking-wide text-gray-600">Clean next</h4>
              {next.length === 0 ? (
                <p className="mt-1 text-sm text-gray-600">Nothing to suggest.</p>
              ) : (
                <ol className="mt-1 space-y-0.5">
                  {next.map((number) => {
                    const reasons = rowByNumber.get(number)?.reasons.join(' · ') ?? ''
                    return (
                      <li key={number} className="flex items-baseline gap-2 text-sm">
                        <button
                          type="button"
                          onClick={() => dispatch({ type: 'openRoom', room: number })}
                          className="min-h-8 font-semibold tabular-nums text-accent underline-offset-4 hover:underline pointer-coarse:min-h-11"
                          aria-label={`Room ${number} details`}
                        >
                          {number}
                        </button>
                        <span className="truncate text-gray-600" title={reasons}>
                          {reasons}
                        </span>
                      </li>
                    )
                  })}
                </ol>
              )}

              <Button
                className="mt-3 w-full"
                disabled={next.length === 0}
                onClick={() => {
                  dispatch({ type: 'acceptSuggestions', cleaner: cleaner.id })
                  notify(`Assigned ${next.join(', ')} to ${cleaner.name}.`)
                }}
              >
                Accept suggestions<span className="sr-only"> for {cleaner.name}</span>
              </Button>
            </li>
          )
        })}
      </ul>
    </>
  )
})

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-gray-50 py-1.5">
      <dt className="text-xs text-gray-600">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  )
}
