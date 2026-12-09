// Who is in the board right now. Nothing of this is saved.

// What a window shows: the canvas point in the middle of the window, plus zoom.
// The middle (not the offset) works for windows of any size.
export interface Viewport {
  x: number
  y: number
  scale: number
}

// One peer per connection (window). Name and avatar come from the server, from the login.
export interface Peer {
  peerId: string
  name: string
  avatarUrl?: string
  color: string
  viewport?: Viewport
  selectedId?: string | null
  // Only in this browser: where the peer's mouse is, in canvas coordinates.
  cursor?: { x: number; y: number }
}

// What this window sends.
export type PresenceUpdate =
  | { type: 'cursor'; x: number; y: number }
  | { type: 'cursor-hide' }
  | ({ type: 'viewport' } & Viewport)
  | { type: 'select'; objectId: string | null }

// What the server sends about the others.
export type PresenceMessage =
  | { type: 'presence'; you: Peer; peers: Peer[] }
  | { type: 'join'; peer: Peer }
  | { type: 'leave'; peerId: string }
  | { type: 'cursor'; peerId: string; x: number; y: number }
  | { type: 'cursor-hide'; peerId: string }
  | ({ type: 'viewport'; peerId: string } & Viewport)
  | { type: 'select'; peerId: string; objectId: string | null }
