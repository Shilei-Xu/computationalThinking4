import { Hono } from 'hono'
import { stream } from 'hono/streaming'
import { type ChatMessage, chatStream } from './chat.js'
import { type Env, requireBoardMember } from './middleware.js'
import { presentUserIds } from './rooms.js'
import { isOutOfCredits, summarize } from './summary.js'
import { addMember, deleteBoard, findProfileByEmail, getBoard, getObject, insertBoard, listBoards, listObjects, renameBoard } from './storage.js'

// REST routes for the boards and for the objects on one board.
// Who is logged in is already checked in index.ts (requireLogin).
export const boards = new Hono<Env>()

// Every route with a board id is only for members of that board.
boards.use('/:id/*', requireBoardMember)

// live: who is in the board right now (every person once), so the overview can show it.
boards.get('/', async (c) => {
  const list = await listBoards(c.get('user').id)
  return c.json(list.map(board => ({ ...board, live: presentUserIds(board.id) })))
})

boards.post('/', async (c) => {
  const { id, name } = await c.req.json()
  if (typeof id !== 'string' || typeof name !== 'string') return c.json({ error: 'Board needs an id and a name' }, 400)
  const board = await insertBoard({ id, name }, c.get('user').id)
  if (!board) return c.json({ error: 'A board with this id already exists' }, 409)
  return c.json(board, 201)
})

// Adds someone to a board by email. They must have logged in once, so we know them.
boards.post('/:id/members', async (c) => {
  const boardId = c.req.param('id')
  const { email } = await c.req.json()
  if (typeof email !== 'string') return c.json({ error: 'Member needs an email' }, 400)
  if (!(await getBoard(boardId))) return c.json({ error: 'Board not found' }, 404)
  const profile = await findProfileByEmail(email.trim().toLowerCase())
  if (!profile) return c.json({ error: 'Nobody with this email has logged in yet' }, 404)
  if (!(await addMember(boardId, profile.id))) return c.json({ error: 'Already a member' }, 409)
  return c.json({ id: profile.id, name: profile.name, avatarUrl: profile.avatarUrl }, 201)
})

boards.get('/:id', async (c) => {
  const board = await getBoard(c.req.param('id'))
  if (!board) return c.json({ error: 'Board not found' }, 404)
  return c.json(board)
})

boards.patch('/:id', async (c) => {
  const { name } = await c.req.json()
  if (typeof name !== 'string') return c.json({ error: 'Board needs a name' }, 400)
  const board = await renameBoard(c.req.param('id'), name)
  if (!board) return c.json({ error: 'Board not found' }, 404)
  return c.json(board)
})

boards.delete('/:id', async (c) => {
  const deleted = await deleteBoard(c.req.param('id'))
  if (!deleted) return c.json({ error: 'Board not found' }, 404)
  return c.body(null, 204)
})

boards.get('/:id/objects', async (c) => {
  const boardId = c.req.param('id')
  if (!(await getBoard(boardId))) return c.json({ error: 'Board not found' }, 404)
  return c.json(await listObjects(boardId))
})

// Summarizes the text of a sticky note in one sentence. The frontend puts the answer on a new note.
boards.post('/:id/objects/:objectId/summary', async (c) => {
  const object = await getObject(c.req.param('id'), c.req.param('objectId'))
  if (!object) return c.json({ error: 'Object not found' }, 404)
  if (object.type !== 'sticky-note' || typeof object.text !== 'string' || !object.text.trim()) {
    return c.json({ error: 'Only a sticky note with text can be summarized' }, 400)
  }
  try {
    return c.json({ summary: await summarize(object.text) })
  }
  catch (error) {
    if (isOutOfCredits(error)) return c.json({ error: 'Out of AI credits' }, 429)
    throw error
  }
})

// Chat with the brainstorming agent about this board. The server keeps no history:
// the frontend sends the last messages along every time. The answer streams as JSON lines.
const MAX_MESSAGES = 12
const MAX_LENGTH = 4000

boards.post('/:id/chat', async (c) => {
  const body = await c.req.json()
  const messages: ChatMessage[] = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m: any) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string')
    .slice(-MAX_MESSAGES)
    .map((m: ChatMessage) => ({ role: m.role, content: m.content.slice(0, MAX_LENGTH) }))
  if (messages.at(-1)?.role !== 'user') return c.json({ error: 'The last message must come from the user' }, 400)
  const view = { x: Number(body.view?.x) || 0, y: Number(body.view?.y) || 0 }
  const confirmed = body.confirm === true

  c.header('Content-Type', 'application/x-ndjson')
  return stream(c, async (out) => {
    for await (const event of chatStream(c.req.param('id'), messages, view, confirmed)) {
      await out.write(`${JSON.stringify(event)}\n`)
    }
  })
})
