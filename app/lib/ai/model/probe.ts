/**
 * The test of one model: two small questions, one for a text and one for JSON. Far under a cent at a cloud. It asks
 * with everything that the app will ask with, so what fails here would have failed in front of the learner.
 */
import { z } from 'zod';

import type { AskRequest, AskResult, Probe, SchemaLevel } from './port';
import { portableSchema, readJson } from './schema';

type Answer = Extract<AskResult, { ok: true }>;

const SYSTEM = 'You do what is asked and write nothing else.';

/**
 * Long enough to measure how fast it writes, which one word would not be. IN WORDS AND NOT IN DIGITS: a digit is a
 * token of its own, and hasThought() needs a text with far more letters than tokens.
 */
const TEXT: AskRequest = { purpose: 'test:text', system: SYSTEM, messages: [{ role: 'user', content: 'Write the numbers from one to thirty in English words, with a space between them.' }], maxTokens: 300, thinking: 'off' };

const answerSchema = z.object({ word: z.string() });
const JSON_WORD: AskRequest = {
  purpose: 'test:json',
  system: SYSTEM,
  messages: [{ role: 'user', content: 'Answer with the word ok.' }],
  maxTokens: 100,
  thinking: 'off',
  json: { name: 'test_word', schema: portableSchema(answerSchema) },
};

/** A word is one or two tokens. More tokens than letters means that it wrote something that nobody sees. */
function hasThought({ text, usage }: Answer): boolean {
  return usage.outputTokens !== null && usage.outputTokens > text.length;
}

/** Tokens per second. The count holds the hidden thinking, so then the time of it counts too. null: nobody counted. */
function speedOf(answer: Answer, pieces: number): number | null {
  const { usage, ms } = answer;
  const writing = pieces > 1 && !hasThought(answer) ? ms.total - ms.first : ms.total;
  if (usage.outputTokens === null || writing <= 0) return null;
  return Math.round((usage.outputTokens / writing) * 10_000) / 10;
}

/** A server that takes the field and ignores it is worth as much as one that has no such field. */
function levelOf({ text, schemaLevel }: Answer): SchemaLevel | null {
  return readJson(answerSchema, text) === null ? 'none' : schemaLevel;
}

export async function probeModel({ ask, at }: { ask: (request: AskRequest) => Promise<AskResult>; at: number }): Promise<Probe> {
  let pieces = 0;
  const streamed = await ask({ ...TEXT, onDelta: () => { pieces += 1; } });
  // Some servers answer, but not as a stream.
  const text = !streamed.ok && streamed.problem === 'failed' ? await ask(TEXT) : streamed;
  // 'cut-off' is an answer too: the model has only thought. So it took the stream, and it cannot stop thinking.
  if (!text.ok) return { at, schema: null, streams: text.problem === 'cut-off' && streamed === text, thinkingOff: false, firstMs: null, tokensPerSecond: null, problem: text.problem };

  const seen = { at, streams: streamed.ok, thinkingOff: !hasThought(text), firstMs: Math.round(text.ms.first), tokensPerSecond: speedOf(text, pieces) };
  const json = await ask(JSON_WORD);
  if (!json.ok) return { ...seen, schema: null, problem: json.problem };
  if (json.finish === 'length') return { ...seen, schema: null, problem: 'cut-off' };
  return { ...seen, schema: levelOf(json), problem: null };
}
