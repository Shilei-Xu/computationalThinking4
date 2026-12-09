import type { LiveCommand } from '~/types/canvas-object'
import type { PresenceMessage, PresenceUpdate } from '~/types/presence'

// One connection for the whole app: useBoard is called in several components.
let socket: WebSocket | null = null

// The only place that knows about the WebSocket. The browser sends the login cookies
// along with the handshake; the backend checks them once, when the connection opens.
export function useLive() {
  const apiBase = useRuntimeConfig().public.apiBase

  function connect(boardId: string, onMessage: (message: LiveCommand | PresenceMessage) => void) {
    disconnect()
    socket = new WebSocket(`${apiBase.replace(/^http/, 'ws')}/boards/${boardId}/live`)
    socket.addEventListener('message', event => onMessage(JSON.parse(event.data)))
  }

  function disconnect() {
    socket?.close()
    socket = null
  }

  // Commands sent while the connection is still opening go out as soon as it is open.
  function send(command: LiveCommand | PresenceUpdate) {
    const current = socket
    if (!current) return
    const message = JSON.stringify(command)
    if (current.readyState === WebSocket.CONNECTING) current.addEventListener('open', () => current.send(message), { once: true })
    else if (current.readyState === WebSocket.OPEN) current.send(message)
  }

  return { connect, disconnect, send }
}
