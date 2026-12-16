// Asks the backend for a one-sentence summary of a sticky note. It may take a few seconds:
// the backend asks an AI model.
export function useSummary() {
  const api = $fetch.create({ baseURL: useRuntimeConfig().public.apiBase, credentials: 'include' })

  async function summarize(boardId: string, objectId: string) {
    const { summary } = await api<{ summary: string }>(`/boards/${boardId}/objects/${objectId}/summary`, { method: 'POST' })
    return summary
  }

  return { summarize }
}
