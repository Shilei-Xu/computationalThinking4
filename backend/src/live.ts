import type { Context } from 'hono'
import type { WSContext, WSEvents } from 'hono/ws'
import type { Env } from './middleware.js'
import { broadcast, join, leave, othersOf, peerOf } from './rooms.js'
import { deleteObject, insertObject, updateObject, type BoardObject } from './storage.js'

// The live connection of a board. Who may connect is checked once, at the handshake,
// by requireLogin and requireBoardMember (see index.ts); messages are not checked again.

// Only these fields may be changed. Everything else is ignored,
// otherwise an update with "board_id" would move the object onto another board.
const EDITABLE = ['x', 'y', 'width', 'height', 'text', 'fontSize', 'bold', 'color']
const CREATABLE = ['id', 'type', ...EDITABLE]

function pick(source: Record<string, unknown>, keys: string[]) {
  return Object.fromEntries(Object.entries(source).filter(([key]) => keys.includes(key)))
}

// Updates are saved once an object has not changed for SAVE_DELAY,
// so dragging or typing does not write to the database once per pixel or letter.
const SAVE_DELAY = 300
const pending = new Map<string, { changes: Record<string, unknown>; timer: ReturnType<typeof setTimeout> }>()

function scheduleSave(boardId: string, id: string, changes: Record<string, unknown>) {
  const previous = pending.get(id)
  clearTimeout(previous?.timer)
  const merged = { ...previous?.changes, ...changes }
  const timer = setTimeout(() => {
    pending.delete(id)
    updateObject(boardId, id, merged).catch(console.error)
  }, SAVE_DELAY)
  pending.set(id, { changes: merged, timer })
}

function cancelSave(id: string) {
  clearTimeout(pending.get(id)?.timer)
  pending.delete(id)
}

// Every command goes to the others in the room right away, then into the database.
function handle(boardId: string, sender: WSContext, command: Record<string, any>) {
  if (command.type === 'create' && typeof command.object?.id === 'string') {
    const object = pick(command.object, CREATABLE) as BoardObject
    broadcast(boardId, sender, { type: 'create', object })
    insertObject(boardId, object).catch(console.error)
  }
  else if (command.type === 'update' && typeof command.id === 'string' && command.changes) {
    const changes = pick(command.changes, EDITABLE)
    broadcast(boardId, sender, { type: 'update', id: command.id, changes })
    scheduleSave(boardId, command.id, changes)
  }
  else if (command.type === 'delete' && typeof command.id === 'string') {
    broadcast(boardId, sender, { type: 'delete', id: command.id })
    cancelSave(command.id)
    deleteObject(boardId, command.id).catch(console.error)
  }
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

// Who is where: passed on to the others, never saved. The server only remembers
// viewport and selection in memory, so whoever comes later sees them right away.
function handlePresence(boardId: string, sender: WSContext, message: Record<string, any>) {
  const peer = peerOf(boardId, sender)
  if (!peer) return
  const { peerId } = peer
  if (message.type === 'cursor' && isNumber(message.x) && isNumber(message.y)) {
    broadcast(boardId, sender, { type: 'cursor', peerId, x: message.x, y: message.y })
  }
  else if (message.type === 'cursor-hide') {
    broadcast(boardId, sender, { type: 'cursor-hide', peerId })
  }
  else if (message.type === 'viewport' && isNumber(message.x) && isNumber(message.y) && isNumber(message.scale) && message.scale > 0) {
    peer.viewport = { x: message.x, y: message.y, scale: message.scale }
    broadcast(boardId, sender, { type: 'viewport', peerId, ...peer.viewport })
  }
  else if (message.type === 'select' && (typeof message.objectId === 'string' || message.objectId === null)) {
    peer.selectedId = message.objectId
    broadcast(boardId, sender, { type: 'select', peerId, objectId: message.objectId })
  }
}

export function liveEvents(c: Context<Env>): WSEvents {
  const boardId = c.req.param('id')!
  const user = c.get('user')
  return {
    // The newcomer learns who is already there; the others learn who comes.
    onOpen(_event, ws) {
      const peer = join(boardId, ws, user)
      ws.send(JSON.stringify({ type: 'presence', you: peer, peers: othersOf(boardId, ws) }))
      broadcast(boardId, ws, { type: 'join', peer })
    },
    onMessage(event, ws) {
      let command
      try {
        command = JSON.parse(String(event.data))
      }
      catch {
        return // Broken JSON is ignored, the server keeps running.
      }
      if (!command || typeof command !== 'object') return
      handle(boardId, ws, command)
      handlePresence(boardId, ws, command)
    },
    onClose(_event, ws) {
      const peer = leave(boardId, ws)
      if (peer) broadcast(boardId, ws, { type: 'leave', peerId: peer.peerId })
    },
  }
}
