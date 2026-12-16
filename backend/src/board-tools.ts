import { createTool } from '@mastra/core/tools'
import { z } from 'zod'
import { flushPending, runCommand } from './live.js'
import { getObject, listObjects } from './storage.js'

// The tools of the brainstorming agent. The board id comes from the route and sits in the closure:
// the model can never name another board. Every change goes through the same commands
// as the WebSocket, so everyone in the board sees it live.
// Results stay small, and errors are plain sentences the model can act on.

// The same starting values a new sticky note gets in the frontend (useBoard).
const GRID_SIZE = 24
const STICKY_NOTE = { type: 'sticky-note', width: GRID_SIZE * 8, height: GRID_SIZE * 8, fontSize: 18, bold: false, color: 'yellow' }

const snap = (value: number) => Math.round(value / GRID_SIZE) * GRID_SIZE

async function stickyNotes(boardId: string) {
  await flushPending(boardId)
  const objects = await listObjects(boardId)
  return objects
    .filter(object => object.type === 'sticky-note')
    .map(({ id, text, x, y, width, height }) => ({ id, text, x, y, width, height }))
}

// Checks that the sticky note lies on this board. Returns an error sentence if not.
async function checkPostit(boardId: string, id: string) {
  const object = await getObject(boardId, id)
  if (object?.type === 'sticky-note') return undefined
  const existing = (await stickyNotes(boardId)).map(note => `${note.id} „${String(note.text ?? '').slice(0, 30)}"`)
  return `Post-it ${id} gibt es auf diesem Board nicht. Vorhanden sind: ${existing.join(', ') || 'keine'}.`
}

export function boardTools(boardId: string, confirmed: boolean) {
  const get_board = createTool({
    id: 'get_board',
    description: 'Liest alle Post-its des Boards neu: id, text, x, y, width, height.',
    inputSchema: z.object({}),
    execute: async () => ({ postits: await stickyNotes(boardId) }),
  })

  const create_postit = createTool({
    id: 'create_postit',
    description: 'Legt ein neues Post-it (192 x 192) mit der linken oberen Ecke bei x, y an.',
    inputSchema: z.object({ text: z.string(), x: z.number(), y: z.number() }),
    execute: async ({ text, x, y }) => {
      const id = crypto.randomUUID()
      await runCommand(boardId, { type: 'create', object: { ...STICKY_NOTE, id, text, x: snap(x), y: snap(y) } })
      return { id }
    },
  })

  const move_postit = createTool({
    id: 'move_postit',
    description: 'Verschiebt ein Post-it, sodass seine linke obere Ecke bei x, y liegt.',
    inputSchema: z.object({ id: z.string(), x: z.number(), y: z.number() }),
    execute: async ({ id, x, y }) => {
      const error = await checkPostit(boardId, id)
      if (error) return { error }
      await runCommand(boardId, { type: 'update', id, changes: { x: snap(x), y: snap(y) } })
      return { result: 'verschoben' }
    },
  })

  const propose_text_changes = createTool({
    id: 'propose_text_changes',
    description: 'Zeigt dem Nutzer einen Button, mit dem er vorgeschlagene Textänderungen bestätigt. '
      + 'Rufe es auf, nachdem du im Chat genannt hast, welche Post-its du wie ändern würdest. Ändert selbst nichts.',
    inputSchema: z.object({ changes: z.array(z.object({ id: z.string(), text: z.string() })) }),
    execute: async ({ changes }) => {
      for (const { id } of changes) {
        const error = await checkPostit(boardId, id)
        if (error) return { error }
      }
      return { result: 'Vorschlag angezeigt, warte auf Bestätigung.' }
    },
  })

  // Only in a request the user confirmed with the button: without it, the agent cannot change texts.
  const update_text = createTool({
    id: 'update_text',
    description: 'Ändert den Text eines Post-its. Nur für die Änderungen, die der Nutzer bestätigt hat.',
    inputSchema: z.object({ id: z.string(), text: z.string() }),
    execute: async ({ id, text }) => {
      const error = await checkPostit(boardId, id)
      if (error) return { error }
      await runCommand(boardId, { type: 'update', id, changes: { text } })
      return { result: 'geändert' }
    },
  })

  const tools = { get_board, create_postit, move_postit, propose_text_changes }
  return confirmed ? { ...tools, update_text } : tools
}
