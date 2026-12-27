/** One question to OpenRouter for the benches, with the money that it cost counted up to a limit. */
import { z } from 'zod';

const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + (process.env.CHROME_MAJOR ?? '150') + '.0.0.0 Safari/537.36';

const replySchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
  usage: z.object({ cost: z.number().optional() }).optional(),
});

export interface ChatBody {
  model: string;
  messages: { role: string; content: string }[];
  max_tokens: number;
  temperature?: number;
  reasoning: { enabled: boolean } | { effort: 'low' };
}

export interface Purse {
  spent: () => number;
  chat: (body: ChatBody) => Promise<string>;
}

export function createPurse(mostUsd: number): Purse {
  const key = process.env.OPENROUTER_API_KEY;
  let spent = 0;
  return {
    spent: () => spent,
    async chat(body) {
      if (key === undefined) throw new Error('It needs OPENROUTER_API_KEY.');
      if (spent >= mostUsd) throw new Error('The money of this run is used up.');
      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'User-Agent': BROWSER },
        body: JSON.stringify({ ...body, provider: { data_collection: 'deny' }, usage: { include: true } }),
        signal: AbortSignal.timeout(180_000),
      });
      if (!response.ok) throw new Error(response.status + ' ' + (await response.text()).slice(0, 200));
      const reply = replySchema.parse(await response.json());
      spent += reply.usage?.cost ?? 0;
      return reply.choices[0]?.message.content ?? '';
    },
  };
}

/** Runs the work a few at a time, and gives up after twenty failures. */
export async function each<Item>(items: readonly Item[], work: (item: Item) => Promise<void>): Promise<void> {
  let next = 0;
  let failed = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length && failed < 20) {
      const item = items[next];
      next += 1;
      if (item === undefined) return;
      try {
        await work(item);
      } catch (error) {
        failed += 1;
        console.error(error instanceof Error ? error.message.slice(0, 200) : 'failed');
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
}
