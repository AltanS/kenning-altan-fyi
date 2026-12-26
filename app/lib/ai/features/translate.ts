/**
 * The second translation, from the language model, next to the first one and never in its place. It runs only on
 * what is already on the device: it starts no download.
 */
import type { EngineChoice, FeatureGate, LanguageModel, SecondAnswer, SecondRequest } from '#app/lib/ai/contracts';
import { checkTranslation } from '#app/lib/ai/lm/guards';
import type { ModelRequest } from '#app/lib/ai/lm/client';
import { ModelError } from '#app/lib/ai/lm/errors';
import { pairKey, type Lang, type PairKey } from '#app/lib/lang';

const REGISTER =
  'Keep the meaning exactly, including negation, who does what, time and quantities. Keep the register: German du is Turkish sen. German Sie (formal you) and ihr (several people) are Turkish siz. Turkish sen is German du. Turkish siz is German Sie when one person is addressed politely, and ihr when several friends are addressed. Translate idioms and fixed phrases with the natural equivalent in the target language, never word for word.';

interface Prompt {
  system: string;
  lead: string;
}

/** The wording of the blind test (DESIGN.md 6.6). A pair with no entry was never measured. */
const PROMPTS = new Map<PairKey, Prompt>([
  [
    'de-tr',
    {
      system: `You are a professional translator between German and Turkish. ${REGISTER}`,
      lead: 'Translate from German to Turkish. Reply with the translation only.',
    },
  ],
  [
    'tr-de',
    {
      system: `You are a professional translator between Turkish and German. ${REGISTER}`,
      lead: 'Translate from Turkish to German. Reply with the translation only.',
    },
  ],
]);

const PARAGRAPH_ABOVE = 600;
const MAX_TOKENS = 400;
const SPARE_TOKENS = 40;

/** What may differ between two answers that say the same. */
function comparable(text: string, lang: Lang): string {
  return text
    .normalize('NFC')
    .replace(/[’‘]/g, "'")
    .replace(/[“”„«»]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^"|"$/g, '')
    .replace(/[\s.!?…]+$/u, '')
    .toLocaleLowerCase(lang);
}

export interface SecondAnswerDeps {
  model: () => Promise<LanguageModel | null>;
  gate: FeatureGate;
  choice: (from: Lang, to: Lang) => Promise<EngineChoice | null>;
  now?: () => number;
}

interface Job {
  model: LanguageModel;
  prompt: Prompt;
  request: SecondRequest;
}

type Piece = { ok: true; text: string } | { ok: false; answer: SecondAnswer };

async function translatePiece({ model, prompt, request }: Job, source: string): Promise<Piece> {
  const call: ModelRequest = {
    system: prompt.system,
    messages: [{ role: 'user', content: `${prompt.lead}\n\n${source}` }],
    maxTokens: Math.min(MAX_TOKENS, Math.ceil(source.length / 2) + SPARE_TOKENS),
    temperature: 0,
    signal: request.signal,
    background: true,
  };
  const result = await model.generate(call);
  request.signal?.throwIfAborted();
  // Ended by an unload and not by the caller.
  if (result.finish === 'abort') return { ok: false, answer: { state: 'absent' } };
  if (result.finish === 'length') return { ok: false, answer: { state: 'refused', failure: 'too-long' } };
  const checked = checkTranslation({ source, text: result.text, to: request.to });
  if (!checked.ok) return { ok: false, answer: { state: 'refused', failure: checked.failure } };
  return { ok: true, text: checked.text };
}

/** A long text goes paragraph by paragraph. The separators stay as they were. */
async function translateText(job: Job): Promise<Piece> {
  const { text } = job.request;
  const parts = text.length > PARAGRAPH_ABOVE ? text.split(/(\n+)/) : [text];
  const done: string[] = [];
  for (const part of parts) {
    if (part.trim() === '') {
      done.push(part);
      continue;
    }
    const piece = await translatePiece(job, part);
    if (!piece.ok) return piece;
    done.push(piece.text);
  }
  return { ok: true, text: done.join('') };
}

export function createSecondAnswer(deps: SecondAnswerDeps): (request: SecondRequest) => Promise<SecondAnswer> {
  const now = deps.now ?? (() => performance.now());
  return async (request) => {
    const { from, to } = request;
    const prompt = PROMPTS.get(pairKey(from, to));
    if (from === to || prompt === undefined) return { state: 'absent' };
    const choice = await deps.choice(from, to);
    if (choice?.second !== 'model') return { state: 'absent' };
    const model = await deps.model();
    if (model === null) return { state: 'absent' };
    const decision = deps.gate.decide({ modelId: model.modelId, feature: 'translate', target: to, source: from });
    if (decision === 'closed') return { state: 'absent' };
    const status = await model.status();
    if (status.state !== 'ready') return { state: 'absent' };
    request.signal?.throwIfAborted();

    const started = now();
    let piece: Piece;
    try {
      piece = await translateText({ model, prompt, request });
    } catch (error) {
      request.signal?.throwIfAborted();
      // The first answer is still on the screen, so a model that broke only leaves the place empty.
      if (error instanceof ModelError) return { state: 'absent' };
      throw error;
    }
    if (!piece.ok) return piece.answer;
    if (comparable(piece.text, to) === comparable(request.first, to)) return { state: 'same' };
    return {
      state: 'ok',
      unread: decision === 'unread',
      result: {
        text: piece.text,
        engine: 'model',
        role: 'second',
        weak: false,
        pivot: null,
        registerUnknown: false,
        ms: now() - started,
      },
    };
  };
}
