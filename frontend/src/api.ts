// A small typed wrapper around fetch. Every call goes to the backend under /api.
// On any failure it throws an Error whose message is fit to show on screen.

import type { GuestRequest, RequestStatus, Room, Task, TaskItem } from './types'

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error("Can't reach the server. Check the connection and try again.")
  }
  // The backend's errors look like {"detail": "Room 104 is not occupied, so it can't be checked out."}
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const detail = typeof data?.detail === 'string' ? data.detail : null
    throw new Error(detail ?? `Something went wrong (HTTP ${response.status}).`)
  }
  return data as T
}

export const api = {
  getRooms: () => call<Room[]>('/rooms'),
  checkOut: (room: string) => call<Room>(`/rooms/${room}/checkout`, 'POST'),
  checkIn: (room: string) => call<Room>(`/rooms/${room}/checkin`, 'POST'),
  assign: (room: string, name: string) => call<Room>(`/rooms/${room}/assign`, 'POST', { name }),
  completeTask: (taskId: number) => call<Task>(`/tasks/${taskId}/complete`, 'POST'),
  getStaff: () => call<string[]>('/staff'),
  getRequests: (status?: RequestStatus) =>
    call<GuestRequest[]>(status ? `/requests?status=${status}` : '/requests'),
  submitRequest: (text: string, room: string) => call<GuestRequest>('/requests', 'POST', { text, room }),
  resolveRequest: (id: number, room: string, items: TaskItem[]) =>
    call<GuestRequest>(`/requests/${id}/resolve`, 'POST', { room, items }),
  dismissRequest: (id: number) => call<GuestRequest>(`/requests/${id}/dismiss`, 'POST'),
}

// Turns anything that was thrown into a message for the screen.
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.'
}
