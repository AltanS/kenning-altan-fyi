/**
 * The one reader of a stream. Every provider sends lines of "data: ...", and Anthropic puts a name in front of each.
 *
 * Every line of data counts as one event. The standard joins several lines into one, but no provider writes that,
 * and some leave out the empty line between two events.
 */
export interface StreamEvent {
  /** null: the provider gives its events no name. */
  name: string | null;
  data: string;
}

/** A lone "\r" at the end of the text so far may be the first half of "\r\n", so it waits. */
const LINE_END = /\r\n|\n|\r(?!$)/u;

function createLineReader(): (line: string) => StreamEvent | null {
  let name: string | null = null;
  return (line) => {
    if (line === '') name = null;
    const colon = line.indexOf(':');
    // A colon in front is a comment. OpenRouter sends ": OPENROUTER PROCESSING" while it waits.
    if (colon <= 0) return null;
    const field = line.slice(0, colon);
    const value = line.slice(colon + 1).replace(/^ /u, '');
    if (field === 'event') name = value;
    return field === 'data' ? { name, data: value } : null;
  };
}

export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<StreamEvent, void, undefined> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const readLine = createLineReader();
  let rest = '';
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      rest += decoder.decode(part.value, { stream: true });
      const lines = rest.split(LINE_END);
      rest = lines.pop() ?? '';
      for (const line of lines) {
        const event = readLine(line);
        if (event !== null) yield event;
      }
    }
    const last = readLine((rest + decoder.decode()).trimEnd());
    if (last !== null) yield last;
  } finally {
    // Whoever stops listening also ends the request, so the provider stops writing. On a broken stream this rejects.
    await reader.cancel().catch(() => null);
  }
}
