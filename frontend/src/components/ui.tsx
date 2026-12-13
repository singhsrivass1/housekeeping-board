import { useState, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from 'react'
import { navigate } from '../navigation'
import type { RoomStatus } from '../types'

// Small building blocks shared by the screens.

// Occupied grey, dirty amber, ready green: dark text on a light tint, for contrast.
const STATUS_STYLES: Record<RoomStatus, string> = {
  occupied: 'bg-gray-100 text-gray-700',
  dirty: 'bg-amber-100 text-amber-900',
  ready: 'bg-green-100 text-green-800',
}

export function StatusChip({ status }: { status: RoomStatus }) {
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-sm font-medium capitalize ${STATUS_STYLES[status]}`}>
      {status}
    </span>
  )
}

export function ArrivingBadge() {
  return (
    <span className="rounded-md bg-accent-soft px-2 py-0.5 text-sm font-medium text-accent">Arriving today</span>
  )
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary'
  pending?: boolean // shows pendingLabel instead of the children, and disables the button
  pendingLabel?: string
}

export function Button({
  variant = 'secondary',
  pending = false,
  pendingLabel = 'Working…',
  disabled,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const look =
    variant === 'primary'
      ? 'bg-accent text-white hover:bg-accent/90'
      : 'border border-gray-300 bg-white text-gray-900 hover:bg-gray-50'
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || pending}
      className={`min-h-11 rounded-lg px-4 font-medium disabled:cursor-not-allowed disabled:opacity-60 ${look} ${className}`}
    >
      {pending ? pendingLabel : children}
    </button>
  )
}

// A normal link (so "open in new tab" still works) that switches screens without a page reload.
export function Link({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return // let the browser open a new tab or window
    event.preventDefault()
    navigate(to)
  }
  return (
    <a
      href={to}
      onClick={onClick}
      className={className ?? 'inline-flex min-h-11 items-center font-medium text-accent underline underline-offset-4'}
    >
      {children}
    </a>
  )
}

// An error next to the control that caused it. Renders nothing when there's no error.
export function InlineError({ message }: { message: string | null }) {
  if (message === null) return null
  return (
    <p role="alert" className="mt-2 rounded-lg bg-red-50 p-3 text-sm text-red-800">
      {message}
    </p>
  )
}

// A failed load, with a Retry button that shows its own pending state.
export function ErrorMessage({ message, onRetry }: { message: string; onRetry: () => Promise<void> }) {
  const [retrying, setRetrying] = useState(false)
  async function retry() {
    setRetrying(true)
    await onRetry()
    setRetrying(false)
  }
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
      <p>{message}</p>
      <Button className="mt-3" pending={retrying} pendingLabel="Retrying…" onClick={retry}>
        Retry
      </Button>
    </div>
  )
}

// Grey placeholders while the first data loads. Deliberately not animated.
export function Skeleton({ count, boxClassName, layoutClassName = 'space-y-3' }: {
  count: number
  boxClassName: string
  layoutClassName?: string
}) {
  return (
    <div className={layoutClassName}>
      <span role="status" className="sr-only">
        Loading…
      </span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden="true" className={`rounded-xl bg-gray-200 ${boxClassName}`} />
      ))}
    </div>
  )
}
