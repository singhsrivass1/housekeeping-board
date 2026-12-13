// Mirrors the backend's response schemas (backend/app/schemas.py) that the screens use.

export type RoomStatus = 'occupied' | 'dirty' | 'ready'
export type TaskKind = 'cleaning' | 'towels' | 'amenity' | 'note' | 'other'
export type TaskStatus = 'open' | 'done'
export type TaskSource = 'system' | 'staff' | 'guest_ai'
export type RequestStatus = 'needs_review' | 'processed' | 'dismissed'

// How each task kind is shown on screen.
export const KIND_LABELS: Record<TaskKind, string> = {
  towels: 'Towels',
  amenity: 'Amenity',
  cleaning: 'Cleaning',
  note: 'Note',
  other: 'Other',
}

export interface Task {
  id: number
  room_number: string
  kind: TaskKind
  description: string
  status: TaskStatus
  source: TaskSource
  request_id: number | null // the guest request it came from, if any
  created_at: string
  completed_at: string | null
}

export interface Room {
  number: string
  status: RoomStatus
  assignee: string | null
  arriving_today: boolean
  last_event_at: string | null
  open_tasks: Task[]
}

export interface GuestRequest {
  id: number
  room_number: string | null // the room the guest selected
  text: string
  status: RequestStatus
  review_reason: string | null
  ai_output: string | null
  created_at: string
  tasks: Task[] // tasks created from this request
}

// One task for staff to create when resolving a request (TaskItem in the backend).
export interface TaskItem {
  kind: TaskKind
  description: string
}
