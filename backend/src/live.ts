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
const pending = new Map<string, { boardId: string; changes: Record<string, unknown>; timer: ReturnType<typeof setTimeout> }>()

function scheduleSave(boardId: string, id: string, changes: Record<string, unknown>) {
  const previous = pending.get(id)
  clearTimeout(previous?.timer)
  const merged = { ...previous?.changes, ...changes }
  const timer = setTimeout(() => {
    pending.delete(id)
    updateObject(boardId, id, merged).catch(console.error)
  }, SAVE_DELAY)
  pending.set(id, { boardId, changes: merged, timer })
}

// Saves the waiting updates of a board right away, e.g. before the agent reads the board.
export async function flushPending(boardId: string) {
  const saves = [...pending].filter(([, entry]) => entry.boardId === boardId).map(([id, entry]) => {
    clearTimeout(entry.timer)
    pending.delete(id)
    return updateObject(boardId, id, entry.changes)
  })
  await Promise.all(saves)
}

function cancelSave(id: string) {
  clearTimeout(pending.get(id)?.timer)
  pending.delete(id)
}

// Every command goes to the others in the room right away, then into the database.
// Without a sender (the agent's tools), it goes to everyone in the room.
// Returns the save, so the caller decides how to handle a failed one.
export async function runCommand(boardId: string, command: Record<string, any>, sender?: WSContext) {
  if (command.type === 'create' && typeof command.object?.id === 'string') {
    const object = pick(command.object, CREATABLE) as BoardObject
    broadcast(boardId, sender, { type: 'create', object })
    await insertObject(boardId, object)
  }
  else if (command.type === 'update' && typeof command.id === 'string' && command.changes) {
    const changes = pick(command.changes, EDITABLE)
    broadcast(boardId, sender, { type: 'update', id: command.id, changes })
    scheduleSave(boardId, command.id, changes)
  }
  else if (command.type === 'delete' && typeof command.id === 'string') {
    broadcast(boardId, sender, { type: 'delete', id: command.id })
    cancelSave(command.id)
    await deleteObject(boardId, command.id)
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
      runCommand(boardId, command, ws).catch(console.error)
      handlePresence(boardId, ws, command)
    },
    onClose(_event, ws) {
      const peer = leave(boardId, ws)
      if (peer) broadcast(boardId, ws, { type: 'leave', peerId: peer.peerId })
    },
  }
}
