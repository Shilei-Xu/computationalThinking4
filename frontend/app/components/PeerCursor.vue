<script setup lang="ts">
import type { Peer } from '~/types/presence'

// Someone else's mouse pointer. It lives in canvas space, so moving and zooming take it along;
// scale(1 / scale) keeps it the same size on screen at any zoom.
defineProps<{ peer: Peer; x: number; y: number; scale: number }>()
</script>

<template>
  <div
    class="pointer-events-none absolute left-0 top-0 origin-top-left"
    :style="{ transform: `translate(${x}px, ${y}px) scale(${1 / scale})` }"
  >
    <svg width="18" height="20" viewBox="0 0 18 20" class="drop-shadow">
      <path d="M1 1 L17 9 L9.5 11 L6 19 Z" :fill="peer.color" stroke="white" stroke-width="1.5" stroke-linejoin="round" />
    </svg>
    <span
      class="ml-3 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-medium text-white"
      :style="{ backgroundColor: peer.color }"
    >{{ peer.name }}</span>
  </div>
</template>
