<script setup lang="ts">
// Context menu of an object, at the mouse position. Closes on a click elsewhere or Escape.
defineProps<{ x: number; y: number; busy: boolean }>()
const emit = defineEmits<{ summarize: []; close: [] }>()

function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close')
}

onMounted(() => window.addEventListener('keydown', onKeyDown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeyDown))
</script>

<template>
  <div class="fixed inset-0 z-40" @pointerdown="emit('close')" @contextmenu.prevent="emit('close')">
    <div
      class="absolute min-w-40 rounded-xl border bg-white p-1 shadow-lg"
      :style="{ left: `${x}px`, top: `${y}px` }"
      @pointerdown.stop
    >
      <button
        type="button"
        class="w-full rounded-lg px-3 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-60"
        :disabled="busy"
        @click="emit('summarize')"
      >
        {{ busy ? 'Fasse zusammen…' : 'Zusammenfassen' }}
      </button>
    </div>
  </div>
</template>
