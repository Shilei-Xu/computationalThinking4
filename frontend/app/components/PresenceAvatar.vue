<script setup lang="ts">
import type { Peer } from '~/types/presence'

// Picture of a peer, or the first letter of their name if they have none.
defineProps<{ peer: Pick<Peer, 'name' | 'avatarUrl'> }>()
</script>

<template>
  <img v-if="peer.avatarUrl" referrerpolicy="no-referrer" :src="peer.avatarUrl" :alt="peer.name" class="size-8 rounded-full">
  <span v-else class="flex size-8 items-center justify-center rounded-full bg-muted text-sm">{{ peer.name[0] }}</span>
</template>
