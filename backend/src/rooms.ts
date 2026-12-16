import type { WSContext } from 'hono/ws'
import type { Member } from './storage.js'

// Who is in a board right now. Kept only in memory, never saved:
// it is gone when the connection closes or the server restarts.

export type Viewport = { x: number; y: number; scale: number }

// One peer per connection (window), so the same person can be there twice, each with their own color.
// Name and avatar come from the login (requireLogin), never from the client.
export type Peer = {
  peerId: string
  name: string
  avatarUrl?: string
  color: string
  viewport?: Viewport
  selectedId?: string | null
}

const COLORS = ['#e5484d', '#3e63dd', '#30a46c', '#f76b15', '#8e4ec6', '#12a594', '#d6409f', '#ad7f58']

// One room per board, with the open connections of everyone looking at it.
const rooms = new Map<string, Map<WSContext, Peer & { userId: string }>>()

// The first color nobody in the room has yet; with more peers than colors they repeat.
function freeColor(room: Map<WSContext, Peer>) {
  const used = new Set([...room.values()].map(peer => peer.color))
  return COLORS.find(color => !used.has(color)) ?? COLORS[room.size % COLORS.length]
}

export function join(boardId: string, ws: WSContext, user: Member) {
  if (!rooms.has(boardId)) rooms.set(boardId, new Map())
  const room = rooms.get(boardId)!
  const peer = { peerId: crypto.randomUUID(), name: user.name, avatarUrl: user.avatarUrl, color: freeColor(room) }
  room.set(ws, { ...peer, userId: user.id })
  return peer
}

export function leave(boardId: string, ws: WSContext) {
  const room = rooms.get(boardId)
  const peer = room?.get(ws)
  room?.delete(ws)
  if (room?.size === 0) rooms.delete(boardId)
  return peer
}

export function peerOf(boardId: string, ws: WSContext) {
  return rooms.get(boardId)?.get(ws)
}

// What others may learn about a peer: without the user id.
export function toPeer({ userId: _userId, ...peer }: Peer & { userId: string }): Peer {
  return peer
}

export function othersOf(boardId: string, ws: WSContext) {
  return [...(rooms.get(boardId) ?? [])].filter(([other]) => other !== ws).map(([, peer]) => toPeer(peer))
}

export function broadcast(boardId: string, sender: WSContext | undefined, message: object) {
  const text = JSON.stringify(message)
  for (const ws of rooms.get(boardId)?.keys() ?? []) {
    if (ws !== sender) ws.send(text)
  }
}

// Who is in the board, for the overview: every person once, even with several windows open.
export function presentUserIds(boardId: string) {
  return [...new Set([...(rooms.get(boardId)?.values() ?? [])].map(peer => peer.userId))]
}
