export interface ChatEntry {
  role: 'user' | 'assistant'
  content: string
  // The agent proposed text changes: the chat shows the confirm button below this answer.
  proposal?: boolean
}

type ChatEvent =
  | { type: 'text'; text: string }
  | { type: 'tool'; name: string }
  | { type: 'tool-done'; name: string }
  | { type: 'error'; message: string }

// The chat with the brainstorming agent. The server keeps no history, so every request
// sends the messages along. The answer streams in as JSON lines: text bit by bit, and tool events.
export function useChat(boardId: string) {
  const { apiBase } = useRuntimeConfig().public
  const messages = ref<ChatEntry[]>([])
  const activeTool = ref<string | null>(null)
  const busy = ref(false)

  async function send(text: string, view: { x: number; y: number }, confirm = false) {
    messages.value.forEach(message => (message.proposal = false))
    messages.value.push({ role: 'user', content: text })
    const history = messages.value.filter(message => message.content).map(({ role, content }) => ({ role, content }))
    messages.value.push({ role: 'assistant', content: '' })
    const answer = messages.value.at(-1)!
    busy.value = true
    try {
      const response = await fetch(`${apiBase}/boards/${boardId}/chat`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history, view, confirm }),
      })
      if (!response.ok || !response.body) throw new Error(`Chat failed: ${response.status}`)
      await readLines(response.body, event => apply(answer, event))
    }
    catch {
      answer.content ||= 'Da ist etwas schiefgegangen.'
    }
    finally {
      busy.value = false
      activeTool.value = null
    }
  }

  function apply(answer: ChatEntry, event: ChatEvent) {
    if (event.type === 'text') answer.content += event.text
    else if (event.type === 'tool') activeTool.value = event.name
    else if (event.type === 'tool-done') {
      activeTool.value = null
      if (event.name === 'propose_text_changes') answer.proposal = true
    }
    else if (event.type === 'error') answer.content += `${answer.content ? '\n\n' : ''}${event.message}`
  }

  return { messages, activeTool, busy, send }
}

// Reads a streamed body line by line; every complete line is one JSON event.
async function readLines(body: ReadableStream<Uint8Array>, onEvent: (event: ChatEvent) => void) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop()!
    for (const line of lines) {
      if (line.trim()) onEvent(JSON.parse(line))
    }
  }
}
