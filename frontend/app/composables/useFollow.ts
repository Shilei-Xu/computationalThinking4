import type { Viewport } from '~/types/presence'

type Point = { x: number; y: number }

// Under half a pixel apart counts as the same view. Without this, two windows
// following each other would keep sending tiny rounding differences back and forth.
const SAME_VIEW = 0.5

// Shares what this window shows, and takes over someone else's view while following them.
// The view is the canvas point in the middle of the window, so it fits windows of any size.
export function useFollow(offset: Ref<Point>, scale: Ref<number>) {
  const { peers, sendViewport } = usePresence()
  const followingId = ref<string | null>(null)
  const followed = computed(() => peers.value.find(peer => peer.peerId === followingId.value))

  function center(): Viewport {
    return {
      x: (window.innerWidth / 2 - offset.value.x) / scale.value,
      y: (window.innerHeight / 2 - offset.value.y) / scale.value,
      scale: scale.value,
    }
  }

  function show(viewport: Viewport) {
    const x = window.innerWidth / 2 - viewport.x * viewport.scale
    const y = window.innerHeight / 2 - viewport.y * viewport.scale
    // How far the window edge would move by the zoom alone, in pixels.
    const zoomShift = Math.abs(viewport.scale / scale.value - 1) * Math.max(window.innerWidth, window.innerHeight) / 2
    const nearlySame = Math.abs(x - offset.value.x) < SAME_VIEW && Math.abs(y - offset.value.y) < SAME_VIEW && zoomShift < SAME_VIEW
    if (nearlySame) return // Nothing changes, so nothing is sent either.
    offset.value = { x, y }
    scale.value = viewport.scale
  }

  // Every change of the own view goes to the others; right away too, so the server knows it.
  watch([offset, scale], () => sendViewport(center()), { immediate: true })

  // Follows the peer's view; ends when the peer leaves the board.
  watch(() => followed.value?.viewport, (viewport) => {
    if (!followed.value) followingId.value = null
    else if (viewport) show(viewport)
  })

  return { followingId }
}
