<script setup lang="ts">
// Top right: everyone else in the board, each in the color of their pointer, and at the end yourself.
// Clicking someone follows their view; a frame in their color shows it.
const following = defineModel<string | null>('following', { required: true })
const { you, peers } = usePresence()

const followed = computed(() => peers.value.find(peer => peer.peerId === following.value))
</script>

<template>
  <div class="fixed right-6 top-6 z-20 flex items-center gap-2 rounded-xl border bg-white p-1.5 shadow-lg">
    <button
      v-for="peer in peers"
      :key="peer.peerId"
      type="button"
      :title="`${peer.name} folgen`"
      class="rounded-full"
      @click="following = peer.peerId"
    >
      <PresenceAvatar :peer="peer" :style="{ boxShadow: `0 0 0 2px white, 0 0 0 4px ${peer.color}` }" />
    </button>
    <div v-if="peers.length" class="mx-1 h-6 w-px bg-border" />
    <div v-if="you" class="flex items-center gap-2 pr-1.5">
      <PresenceAvatar :peer="you" />
      <span class="text-sm font-medium">Du</span>
    </div>
  </div>

  <div
    v-if="followed"
    class="pointer-events-none fixed inset-0 z-30 border-4"
    :style="{ borderColor: followed.color }"
  >
    <span
      class="absolute left-1/2 top-0 -translate-x-1/2 rounded-b-md px-2 py-1 text-xs font-medium text-white"
      :style="{ backgroundColor: followed.color }"
    >Du folgst {{ followed.name }}</span>
  </div>
</template>
