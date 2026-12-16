import { Agent } from '@mastra/core/agent'

// Summaries come from a Mastra agent. The model runs on the HfG AI Hub:
// "hfg/<model id>" with the hub's base URL; the key stays in the backend (.env).
const summarizer = new Agent({
  id: 'summarizer',
  name: 'Summarizer',
  instructions: 'Fasse den Text in einem Satz zusammen.',
  model: { id: 'hfg/claude-haiku-5-5', url: process.env.HFG_BASE_URL!, apiKey: process.env.HFG_API_KEY! },
})

export async function summarize(text: string) {
  const result = await summarizer.generate(text)
  return result.text
}

// The AI Hub answers 429 when this week's credits are used up. The error may come wrapped,
// so look along its causes for that status.
export function isOutOfCredits(error: unknown): boolean {
  let current = error as { statusCode?: number; status?: number; cause?: unknown } | undefined
  while (current) {
    if (current.statusCode === 429 || current.status === 429) return true
    current = current.cause as typeof current
  }
  return false
}
