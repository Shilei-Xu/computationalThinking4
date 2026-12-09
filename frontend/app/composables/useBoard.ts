import type { PresenceMessage } from '~/types/presence'
import type { BoardObject, LiveCommand, ObjectChanges, ObjectTemplate, Rect, StyleChanges, TextObject } from '~/types/canvas-object'

const TEXT_DEFAULTS = { text: '', fontSize: FONT_SIZES.M, bold: false }

// Starting attributes of a new object, per variant. Only variants with text get text attributes.
const DEFAULTS: Record<BoardObject['type'], Rect & Partial<TextObject>> = {
  'sticky-note': { x: 0, y: 0, width: GRID_SIZE * 8, height: GRID_SIZE * 8, ...TEXT_DEFAULTS },
  'text': { x: 0, y: 0, width: GRID_SIZE * 10, height: GRID_SIZE * 3, ...TEXT_DEFAULTS },
  'circle': { x: 0, y: 0, width: GRID_SIZE * 6, height: GRID_SIZE * 6 },
}

// The board state is the single source of truth for which objects exist and what they look like.
// Components only read it; every change goes through one of the functions below,
// which update the state right away and then send a command over the live connection.
// credentials: the backend only lets members of the board in, so it needs the login cookies.
export function useBoard() {
  const api = $fetch.create({ baseURL: useRuntimeConfig().public.apiBase, credentials: 'include' })
  const live = useLive()
  const presence = usePresence()
  const objects = useState<BoardObject[]>('objects', () => [])

  // Opens a board and its live connection: from now on, changes of the others arrive here.
  async function load(id: string) {
    objects.value = await api<BoardObject[]>(`/boards/${id}/objects`)
    // Each handler only looks at its own message types.
    live.connect(id, (message) => {
      applyCommand(message)
      presence.apply(message)
    })
  }

  function leave() {
    live.disconnect()
    presence.reset()
  }

  // A command from someone else: only changes the state, sends nothing back.
  function applyCommand(command: LiveCommand | PresenceMessage) {
    if (command.type === 'create' && !objects.value.some(object => object.id === command.object.id)) {
      objects.value = [...objects.value, command.object]
    }
    else if (command.type === 'update') {
      setChanges(command.id, command.changes)
    }
    else if (command.type === 'delete') {
      objects.value = objects.value.filter(object => object.id !== command.id)
    }
  }

  function setChanges(id: string, changes: ObjectChanges) {
    objects.value = objects.value.map(object => (object.id === id ? ({ ...object, ...changes } as BoardObject) : object))
  }

  function insert(object: BoardObject) {
    objects.value = [...objects.value, object]
    live.send({ type: 'create', object })
  }

  function addObject(template: ObjectTemplate, centerX: number, centerY: number) {
    const defaults = DEFAULTS[template.type]
    const id = crypto.randomUUID()
    const x = snapToGrid(centerX - defaults.width / 2)
    const y = snapToGrid(centerY - defaults.height / 2)
    insert({ ...defaults, ...template, id, x, y } as BoardObject)
    return id
  }

  // Works for every variant: the copy keeps all attributes except the id.
  function addCopy(source: BoardObject) {
    const id = crypto.randomUUID()
    insert({ ...source, id })
    return id
  }

  function removeObject(id: string) {
    objects.value = objects.value.filter(object => object.id !== id)
    live.send({ type: 'delete', id })
  }

  // Sent right away: the others see every step. The backend waits before saving.
  function updateObject(id: string, changes: ObjectChanges) {
    setChanges(id, changes)
    live.send({ type: 'update', id, changes })
  }

  function moveObject(id: string, x: number, y: number) {
    updateObject(id, { x, y })
  }

  function resizeObject(id: string, rect: Rect) {
    updateObject(id, rect)
  }

  function updateText(id: string, text: string) {
    updateObject(id, { text })
  }

  function updateStyle(id: string, changes: StyleChanges) {
    updateObject(id, changes)
  }

  return { objects: readonly(objects), load, leave, addObject, addCopy, removeObject, moveObject, resizeObject, updateText, updateStyle }
}
