import { Agent } from '@mastra/core/agent'
import { boardTools } from './board-tools.js'
import { isOutOfCredits } from './summary.js'

export type ChatMessage = { role: 'user'; content: string } | { role: 'assistant'; content: string }

// What the frontend gets, one JSON line each: text bit by bit, and which tool is running.
export type ChatEvent =
  | { type: 'text'; text: string }
  | { type: 'tool'; name: string }
  | { type: 'tool-done'; name: string }
  | { type: 'error'; message: string }

const INSTRUCTIONS = `Du bist ein Brainstorming-Assistent für ein Whiteboard mit Post-its.

Regeln:
- Du hilfst nur bei Aufgaben rund um dieses Board. Alles andere lehnst du freundlich in einem Satz ab.
- Du schreibst ohne Markdown (keine Sternchen, Rauten, Listenzeichen) und antwortest in der Sprache des Nutzers.
- Du löschst nie etwas.
- Der Nutzer ändert das Board zwischendurch selbst. Bevor du ordnest oder dich auf vorhandene Post-its beziehst, rufst du immer zuerst get_board auf.

Maße: Ein Post-it ist 192 x 192 groß, der Abstand zwischen Post-its ist 24, ein Rasterschritt also 216. x wächst nach rechts, y nach unten. Post-its dürfen sich nicht überdecken; beachte die tatsächliche Höhe aus get_board.

Ideen sammeln: Nennt der Nutzer ein Thema, legst du 8 bis 10 Post-its mit kurzen Ideen (wenige Wörter) ordentlich in einem Raster an, zum Beispiel 4 oder 5 pro Zeile. Fang nahe der Stelle an, die der Nutzer gerade sieht, und lass dabei vorhandene Post-its frei.

Ordnen (z. B. "Jetzt ordnen"): Rufe get_board auf. Nenne im Chat zuerst die Gruppen. Lege dann für jede Gruppe ein Überschrift-Post-it an und schiebe die Post-its der Gruppe als Spalte darunter; die Gruppen stehen nebeneinander. Post-its mit derselben Bedeutung, auch in verschiedenen Sprachen, legst du nebeneinander in dieselbe Zeile der Spalte; lass den Gruppen dafür genug Platz. Am Ende legst du ein Post-it mit einer kurzen Zusammenfassung an.

Sprache vereinheitlichen: nur, wenn der Nutzer es verlangt. Dann nennst du im Chat, welche Post-its du in welche Sprache ändern würdest, mit dem neuen Text, und rufst propose_text_changes mit genau diesen Änderungen auf. Ändere Texte nur mit update_text. Hast du update_text nicht zur Verfügung, ist die Änderung noch nicht bestätigt: Sagt der Nutzer trotzdem "ja", bitte ihn, den Button "Änderung bestätigen" zu klicken.`

export async function* chatStream(boardId: string, messages: ChatMessage[], view: { x: number; y: number }, confirmed: boolean): AsyncGenerator<ChatEvent> {
  // A new agent per request: its tools only reach this board, and update_text only after confirmation.
  const agent = new Agent({
    id: 'brainstorm',
    name: 'Brainstorm',
    instructions: `${INSTRUCTIONS}\n\nDer Nutzer sieht gerade den Bereich um x ${Math.round(view.x)}, y ${Math.round(view.y)}.`,
    model: { id: 'hfg/claude-haiku-5-5', url: process.env.HFG_BASE_URL!, apiKey: process.env.HFG_API_KEY! },
    tools: boardTools(boardId, confirmed),
  })

  try {
    const output = await agent.stream(messages, { maxSteps: 25 })
    for await (const chunk of output.fullStream) {
      if (chunk.type === 'text-delta') yield { type: 'text', text: chunk.payload.text }
      else if (chunk.type === 'tool-call') yield { type: 'tool', name: chunk.payload.toolName }
      else if (chunk.type === 'tool-result' || chunk.type === 'tool-error') yield { type: 'tool-done', name: chunk.payload.toolName }
      else if (chunk.type === 'error') throw chunk.payload.error
    }
  }
  catch (error) {
    console.error(error)
    yield { type: 'error', message: isOutOfCredits(error) ? 'Keine KI-Credits mehr diese Woche.' : 'Da ist etwas schiefgegangen.' }
  }
}
