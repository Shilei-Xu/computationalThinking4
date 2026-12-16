<script setup lang="ts">
// Chat with the brainstorming agent, at the right side of the board.
// view: the canvas point in the middle of the window, so the agent places new notes where you look.
const props = defineProps<{ boardId: string; view: () => { x: number; y: number } }>()
const { messages, activeTool, busy, send } = useChat(props.boardId)
const draft = ref('')
const list = ref<HTMLElement>()

const TOOL_LABELS: Record<string, string> = {
  get_board: 'Liest das Board…',
  create_postit: 'Legt Post-it an…',
  move_postit: 'Verschiebt Post-it…',
  propose_text_changes: 'Bereitet Vorschlag vor…',
  update_text: 'Ändert Text…',
}

function onSend() {
  const text = draft.value.trim()
  if (!text || busy.value) return
  draft.value = ''
  send(text, props.view())
}

function onConfirm() {
  send('Änderung bestätigt.', props.view(), true)
}

// Enter sends, Shift+Enter makes a new line.
function onKeyDown(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
  event.preventDefault()
  onSend()
}

// Keeps the newest text in view while the answer streams in.
watch(() => [messages.value.length, messages.value.at(-1)?.content, activeTool.value], async () => {
  await nextTick()
  list.value?.scrollTo({ top: list.value.scrollHeight })
})
</script>

<template>
  <aside class="fixed bottom-6 right-6 top-24 z-10 flex w-96 flex-col rounded-xl border bg-white shadow-lg">
    <div class="border-b px-4 py-3 text-sm font-medium">
      Brainstorming
    </div>
    <div ref="list" class="flex flex-1 flex-col gap-3 overflow-y-auto p-4 text-sm">
      <p v-if="!messages.length" class="text-muted-foreground">
        Nenne ein Thema, z. B. „Ideen für ein Wochenende zu zweit". Später: „Jetzt ordnen".
      </p>
      <template v-for="(message, index) in messages" :key="index">
        <div
          v-if="message.content"
          class="max-w-[85%] whitespace-pre-wrap rounded-xl px-3 py-2"
          :class="message.role === 'user' ? 'self-end bg-blue-500 text-white' : 'self-start bg-muted'"
        >
          {{ message.content }}
        </div>
        <Button v-if="message.proposal && !busy" size="sm" class="self-start" @click="onConfirm">
          Änderung bestätigen
        </Button>
      </template>
      <p v-if="busy" class="text-xs text-muted-foreground">
        {{ activeTool ? TOOL_LABELS[activeTool] ?? `${activeTool}…` : 'Denkt nach…' }}
      </p>
    </div>
    <form class="flex gap-2 border-t p-3" @submit.prevent="onSend">
      <textarea
        v-model="draft"
        rows="2"
        :disabled="busy"
        placeholder="Nachricht an den Agenten"
        class="flex-1 resize-none rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-300 disabled:opacity-60"
        @keydown="onKeyDown"
      />
      <Button type="submit" :disabled="busy || !draft.trim()">
        Senden
      </Button>
    </form>
  </aside>
</template>
