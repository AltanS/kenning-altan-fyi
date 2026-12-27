/**
 * The translation of the pairs for which the app has no prompt, with the wording of the app's prompt and its guard.
 * The app asks only between German and Turkish, so these rows say what a model could do, not what the app does.
 */
import type { LanguageModel } from '#app/lib/ai/contracts';
import { generateText } from '#app/lib/ai/features/feature';
import { checkTranslation } from '#app/lib/ai/lm/guards';
import type { Lang } from '#app/lib/lang';
import { plain, type Outcome } from '../ai-gates/handle';
import type { PageRequest } from '../ai-gates/page/protocol';

const NAMES = { de: 'German', en: 'English', es: 'Spanish', tr: 'Turkish' } as const satisfies Record<Lang, string>;
const MAX_TOKENS = 400;
const SPARE_TOKENS = 40;

/** The pairs of the app's own prompt, which keep it. */
export const isAppPair = (from: Lang, to: Lang) => (from === 'de' && to === 'tr') || (from === 'tr' && to === 'de');

export async function translateOtherPair(
  model: LanguageModel,
  { text, from, to }: { text: string; from: Lang; to: Lang },
): Promise<Outcome> {
  const answer = await generateText(model, {
    system: `You are a professional translator between ${NAMES[from]} and ${NAMES[to]}. Keep the meaning exactly, including negation, who does what, time and quantities. Keep the register. Translate idioms and fixed phrases with the natural equivalent in the target language, never word for word.`,
    messages: [
      {
        role: 'user',
        content: `Translate from ${NAMES[from]} to ${NAMES[to]}. Reply with the translation only.\n\n${text}`,
      },
    ],
    maxTokens: Math.min(MAX_TOKENS, Math.ceil(text.length / 2) + SPARE_TOKENS),
    temperature: 0,
  });
  if (answer.state !== 'text') return plain(answer.state);
  if (answer.finish === 'length') return { ...plain('refused'), failure: 'too-long' };
  const checked = checkTranslation({ source: text, text: answer.text, to });
  return checked.ok ? { ...plain('ok'), shown: checked.text } : { ...plain('refused'), failure: checked.failure };
}

/** For the handler: the app's own pairs go the app's way. */
export function translateElse(
  model: LanguageModel,
  request: Extract<PageRequest, { kind: 'translate' }>,
): Promise<Outcome> | null {
  return isAppPair(request.from, request.to) ? null : translateOtherPair(model, request);
}
