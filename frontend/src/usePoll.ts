import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from './api'

// Loads data with `load`: once on mount, then every `intervalMs` (if given) and
// whenever `reload()` is called. `load` must be a stable function (defined
// outside components), or the effect below would restart on every render.
export function usePoll<T>(load: () => Promise<T>, intervalMs?: number) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const latestCall = useRef(0) // an answer from an older call is ignored

  const reload = useCallback(async () => {
    const thisCall = ++latestCall.current
    try {
      const result = await load()
      if (thisCall === latestCall.current) {
        setData(result)
        setError(null)
      }
    } catch (caught) {
      if (thisCall === latestCall.current) setError(errorMessage(caught))
    }
  }, [load])

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- reload only sets state after `await load()`
    reload()
    if (intervalMs === undefined) return
    const timer = setInterval(reload, intervalMs)
    return () => clearInterval(timer)
  }, [reload, intervalMs])

  // After a failed refresh, `data` keeps the last good answer and `error` says what went wrong.
  return { data, error, isLoading: data === null && error === null, reload }
}
