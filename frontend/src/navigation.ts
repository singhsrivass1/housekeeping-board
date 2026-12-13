import { useEffect, useState } from 'react'

// A tiny router: the URL path decides which screen shows. Enough for three screens.

export function navigate(to: string) {
  window.history.pushState(null, '', to)
  window.dispatchEvent(new PopStateEvent('popstate')) // usePath listens for this
  window.scrollTo(0, 0)
}

export function usePath(): string {
  const [path, setPath] = useState(window.location.pathname)
  useEffect(() => {
    const update = () => setPath(window.location.pathname)
    window.addEventListener('popstate', update) // fired by navigate() and by Back/Forward
    return () => window.removeEventListener('popstate', update)
  }, [])
  return path
}
