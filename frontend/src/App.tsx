import { useEffect, useState, type ReactNode } from 'react'
import { Board } from './components/Board'
import { RequestScreen } from './components/RequestScreen'
import { ReviewScreen } from './components/ReviewScreen'
import { ManagerPage } from './components/manager/ManagerPage'
import { Link } from './components/ui'
import { usePath } from './navigation'

const TITLES: Record<string, string> = {
  '/': 'Board',
  '/request': 'Guest request',
  '/review': 'Review requests',
  '/manager': 'Manager',
}

export default function App() {
  const path = usePath()
  // A toast belongs to the screen it was shown on, so navigating away clears it.
  const [toast, setToast] = useState<{ message: string; id: number; path: string } | null>(null)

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
    setToast({ message, id: Date.now(), path })
  }

  let screen: ReactNode
  if (path === '/') screen = <Board showToast={showToast} />
  else if (path === '/request') screen = <RequestScreen />
  else if (path === '/review') screen = <ReviewScreen showToast={showToast} />
  else if (path === '/manager') screen = <ManagerPage showToast={showToast} />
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
      {/* Always in the page so screen readers announce each message. At the bottom, above
          the safe area (e.g. the iPhone home bar), and drawn above the room sheet. */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-4"
        style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
      >
        {toast?.path === path && (
          <p key={toast.id} className="rounded-lg bg-gray-900 px-4 py-2 text-white shadow-lg">
            {toast.message}
          </p>
        )}
      </div>
    </>
  )
}
