type Point = { x: number; y: number }

// Tells the others where this window's mouse is and which object it has selected.
export function useLocalPresence(offset: Ref<Point>, scale: Ref<number>, selectedId: Ref<string | null>) {
  const { sendCursor, hideCursor, sendSelect } = usePresence()

  // In canvas coordinates, so the others see it in the right place at any zoom.
  function onPointerMove(event: PointerEvent) {
    sendCursor((event.clientX - offset.value.x) / scale.value, (event.clientY - offset.value.y) / scale.value)
  }

  watch(selectedId, id => sendSelect(id), { immediate: true })

  // pointerleave on the whole document: the canvas alone would also fire it over toolbars.
  onMounted(() => {
    window.addEventListener('pointermove', onPointerMove)
    document.documentElement.addEventListener('pointerleave', hideCursor)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('pointermove', onPointerMove)
    document.documentElement.removeEventListener('pointerleave', hideCursor)
  })
}
