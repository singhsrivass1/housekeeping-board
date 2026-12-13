import { useEffect, useState, type ReactNode } from 'react'
import { Board } from './components/Board'
import { RequestScreen } from './components/RequestScreen'
import { ReviewScreen } from './components/ReviewScreen'
import { Link } from './components/ui'
import { usePath } from './navigation'

const TITLES: Record<string, string> = {
  '/': 'Board',
  '/request': 'Guest request',
  '/review': 'Review requests',
}

export default function App() {
  const path = usePath()
  const [toast, setToast] = useState<{ message: string; id: number } | null>(null)

  useEffect(() => {
    document.title = `${TITLES[path] ?? 'Not found'} · Housekeeping`
  }, [path])

  // A toast disappears after 3 seconds; a new one restarts the timer.
  useEffect(() => {
    if (toast === null) return
    const timer = setTimeout(() => setToast(null), 3000)
    return () => clearTimeout(timer)
  }, [toast])

  function showToast(message: string) {
    setToast({ message, id: Date.now() })
  }

  let screen: ReactNode
  if (path === '/') screen = <Board showToast={showToast} />
  else if (path === '/request') screen = <RequestScreen />
  else if (path === '/review') screen = <ReviewScreen showToast={showToast} />
  else
    screen = (
      <main className="mx-auto max-w-lg space-y-3 px-4 py-6">
        <p>This page doesn't exist.</p>
        <Link to="/">Go to the board</Link>
      </main>
    )

  return (
    <>
      {screen}
      {/* Always in the page so screen readers announce each message. Drawn above the room sheet. */}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-4">
        {toast && (
          <p key={toast.id} className="rounded-lg bg-gray-900 px-4 py-2 text-white shadow-lg">
            {toast.message}
          </p>
        )}
      </div>
    </>
  )
}
