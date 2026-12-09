import type { LiveCommand } from '~/types/canvas-object'
import type { Peer, PresenceMessage, Viewport } from '~/types/presence'

// Who else is in the board, and where. Comes only from the server, nothing of it is saved.
export function usePresence() {
  const live = useLive()
  const you = useState<Peer | null>('presenceYou', () => null)
  const peers = useState<Peer[]>('presencePeers', () => [])

  function change(peerId: string, changes: Partial<Peer>) {
    peers.value = peers.value.map(peer => (peer.peerId === peerId ? { ...peer, ...changes } : peer))
  }

  // A message from the server: only changes the state, sends nothing back.
  function apply(message: LiveCommand | PresenceMessage) {
    switch (message.type) {
      case 'presence':
        you.value = message.you
        peers.value = message.peers
        break
      case 'join':
        peers.value = [...peers.value, message.peer]
        break
      case 'leave':
        peers.value = peers.value.filter(peer => peer.peerId !== message.peerId)
        break
      case 'cursor':
        change(message.peerId, { cursor: { x: message.x, y: message.y } })
        break
      case 'cursor-hide':
        change(message.peerId, { cursor: undefined })
        break
      case 'viewport':
        change(message.peerId, { viewport: { x: message.x, y: message.y, scale: message.scale } })
        break
      case 'select':
        change(message.peerId, { selectedId: message.objectId })
        break
    }
  }

  function reset() {
    you.value = null
    peers.value = []
  }

  // Someone else has this object selected: then nobody else may select, move or edit it.
  function lockedBy(objectId: string) {
    return peers.value.find(peer => peer.selectedId === objectId)
  }

  return {
    you: readonly(you),
    peers: readonly(peers),
    apply,
    reset,
    lockedBy,
    sendCursor: (x: number, y: number) => live.send({ type: 'cursor', x, y }),
    hideCursor: () => live.send({ type: 'cursor-hide' }),
    sendViewport: (viewport: Viewport) => live.send({ type: 'viewport', ...viewport }),
    sendSelect: (objectId: string | null) => live.send({ type: 'select', objectId }),
  }
}
