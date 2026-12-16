<script setup lang="ts">
import type { Component } from 'vue'
import type { BoardObject, GestureMode, ObjectTemplate, Rect } from '~/types/canvas-object'
import { House as HouseIcon } from '@lucide/vue'
import { CircleShape, PlainText, StickyNote } from '#components'

// Which component renders which variant of canvas object.
const VARIANTS: Record<BoardObject['type'], Component> = {
  'sticky-note': StickyNote,
  'text': PlainText,
  'circle': CircleShape,
}

const { objects, load, leave, addObject, addCopy, resizeObject, updateText, updateStyle } = useBoard()
// Leaving the board closes its live connection.
onUnmounted(leave)
const board = await useBoards().getBoard(useRoute().params.id as string)
if (board) await load(board.id)

// Local UI state of this user; it is not part of the shared board state.
const scale = ref(1)
const offset = ref({ x: 0, y: 0 })
const selectedId = ref<string | null>(null)
const editingId = ref<string | null>(null)

const gesture = useObjectGesture(scale)
useShortcuts(selectedId, editingId)

// Who else is here: their pointers, selections and views. Own moving or zooming ends following.
const { peers, lockedBy } = usePresence()
const { followingId } = useFollow(offset, scale)
useLocalPresence(offset, scale, selectedId)

const selectedObject = computed(() => objects.value.find(object => object.id === selectedId.value))

// The context bar lives in screen space, centered above the selected object.
const contextBarPosition = computed(() => {
  const object = selectedObject.value
  if (!object) return {}
  const left = offset.value.x + (object.x + object.width / 2) * scale.value
  const top = offset.value.y + object.y * scale.value - 12
  return { left: `${left}px`, top: `${top}px` }
})

function onGrab(object: BoardObject, event: PointerEvent, mode: GestureMode) {
  selectedId.value = object.id
  if (editingId.value !== object.id) gesture.start(event, object, mode)
}

// New objects appear in the middle of the visible area and open straight into editing if they have text.
function onAdd(template: ObjectTemplate) {
  const centerX = (window.innerWidth / 2 - offset.value.x) / scale.value
  const centerY = (window.innerHeight / 2 - offset.value.y) / scale.value
  const id = addObject(template, centerX, centerY)
  onEdit(objects.value.find(object => object.id === id)!)
}

// Right click on a sticky note opens its menu; other objects keep the browser's menu.
const menu = ref<{ objectId: string; x: number; y: number; busy: boolean } | null>(null)
const { summarize } = useSummary()

function onContextMenu(object: BoardObject, event: MouseEvent) {
  if (object.type !== 'sticky-note') return
  event.preventDefault()
  menu.value = { objectId: object.id, x: event.clientX, y: event.clientY, busy: false }
}

// The summary lands on a new sticky note right next to the old one, as a normal create command.
async function onSummarize() {
  if (!menu.value || !board) return
  const { objectId } = menu.value
  menu.value.busy = true
  try {
    const summary = await summarize(board.id, objectId)
    const source = objects.value.find(object => object.id === objectId)
    if (source) addCopy({ ...source, x: source.x + source.width + GRID_SIZE, text: summary } as BoardObject)
  }
  catch (error) {
    const outOfCredits = (error as { statusCode?: number }).statusCode === 429
    window.alert(outOfCredits ? 'Keine KI-Credits mehr diese Woche.' : 'Zusammenfassen hat nicht geklappt.')
  }
  menu.value = null
}

// The canvas point in the middle of the window: the agent places new notes where you look.
function viewCenter() {
  return {
    x: (window.innerWidth / 2 - offset.value.x) / scale.value,
    y: (window.innerHeight / 2 - offset.value.y) / scale.value,
  }
}

function onEdit(object: BoardObject) {
  selectedId.value = object.id
  if ('text' in object) editingId.value = object.id
}
</script>

<template>
  <div v-if="!board" class="flex h-screen flex-col items-center justify-center gap-4">
    <p>Dieses Board gibt es nicht, oder du bist kein Mitglied.</p>
    <Button as-child variant="outline">
      <NuxtLink to="/">Zur Übersicht</NuxtLink>
    </Button>
  </div>
  <div v-else>
    <InfiniteCanvas v-model:scale="scale" v-model:offset="offset" @pointerdown="selectedId = null" @navigate="followingId = null">
      <component
        :is="VARIANTS[object.type]"
        v-for="object in objects"
        :key="object.id"
        :object="object"
        :selected="object.id === selectedId"
        :editing="object.id === editingId"
        :locked-color="lockedBy(object.id)?.color"
        @grab="(event: PointerEvent, mode: GestureMode) => onGrab(object, event, mode)"
        @edit="onEdit(object)"
        @edit-end="editingId = null"
        @text="(text: string) => updateText(object.id, text)"
        @resize="(rect: Rect) => resizeObject(object.id, rect)"
        @contextmenu="(event: MouseEvent) => onContextMenu(object, event)"
      />
      <template v-for="peer in peers" :key="peer.peerId">
        <PeerCursor v-if="peer.cursor" :peer="peer" :x="peer.cursor.x" :y="peer.cursor.y" :scale="scale" />
      </template>
    </InfiniteCanvas>
    <PresenceBar v-model:following="followingId" />
    <ChatPanel :board-id="board.id" :view="viewCenter" />
    <ObjectMenu v-if="menu" :x="menu.x" :y="menu.y" :busy="menu.busy" @summarize="onSummarize" @close="menu = null" />
    <ObjectContextBar
      v-if="selectedObject"
      :object="selectedObject"
      :style="contextBarPosition"
      @change="changes => updateStyle(selectedObject!.id, changes)"
    />
    <ObjectToolbar @add="onAdd" />
    <NuxtLink
      to="/"
      aria-label="Back to all boards"
      class="fixed left-6 top-6 flex size-10 items-center justify-center rounded-xl border bg-white shadow-lg hover:bg-muted"
    >
      <HouseIcon class="size-5" />
    </NuxtLink>
  </div>
</template>
