/** Two new sentences with one phrase of the reader's sentence, written by the model. */
import type { SentenceNote } from '#app/lib/ai/contracts';
import { generateText, openModel, type FeatureAnswer, type FeatureDeps } from '#app/lib/ai/features/feature';
import { exampleLines } from '#app/lib/ai/lm/guards';
import type { Lang } from '#app/lib/lang';

export interface Phrase {
  text: string;
  meaning: string;
  /** Finds any form of the phrase in a sentence. No g flag. */
  pattern: RegExp;
}

export interface MoreExamples {
  open(lang: Lang): Promise<{ unread: boolean } | null>;
  examples(request: {
    lang: Lang;
    phrase: Phrase;
    own: string;
    signal?: AbortSignal;
  }): Promise<FeatureAnswer<SentenceNote[]>>;
}

const MAX_TOKENS = 50;

interface Prompt {
  language: string;
  phrase: string;
  answer: string;
  /** One rule for the fault that judges found in this language. */
  rule?: string;
}

/**
 * The wording of the blind test (DESIGN.md 10.1). Turkish has no prompt on purpose: a ruling keeps new Turkish
 * sentences closed, whatever a gate file says.
 */
const PROMPTS = new Map<Lang, Prompt>([
  [
    'de',
    {
      language: 'German',
      rule: '"Mein", "dein" and "unser" must fit the person: "ich ... mein", "wir ... unser". Food "schmeckt", it does not "gefällt".',
      phrase: 'Phrase: Angst haben vor (to be afraid of)',
      answer: 'Mein Sohn hat Angst vor Hunden.\nHast du Angst vor der Prüfung?',
    },
  ],
  [
    'en',
    {
      language: 'English',
      rule: 'For something that goes on at the moment use "I am doing", not "I do". Use the phrase only with the given meaning.',
      phrase: 'Phrase: be good at (gut sein in)',
      answer: 'My sister is good at maths.\nI am not very good at football.',
    },
  ],
  [
    'es',
    {
      language: 'Spanish',
      phrase: 'Phrase: tener miedo de (to be afraid of)',
      answer: 'Mi hijo tiene miedo de los perros.\n¿Tienes miedo de volar?',
    },
  ],
]);

function systemPrompt({ language, rule }: Prompt): string {
  return (
    `Write two short ${language} sentences that use the given phrase, for a learner at level A2.\n` +
    'Write what people really say in daily life. Every sentence must be complete, correct and make sense. Do not add words like "now" or "today" only to make a sentence longer.\n' +
    (rule === undefined ? '' : `${rule}\n`) +
    'One sentence per line. No numbers, no translation, no other text.'
  );
}

/** The token limit cuts the last sentence in the middle, and no guard can see that. */
const withoutCutLine = (answer: string) => answer.split('\n').slice(0, -1).join('\n');

export function createMoreExamples(deps: FeatureDeps): MoreExamples {
  const openFor = (lang: Lang) => openModel(deps, { feature: 'more-examples', target: lang, source: null });

  return {
    async open(lang) {
      if (!PROMPTS.has(lang)) return null;
      const opened = await openFor(lang);
      return opened === null ? null : { unread: opened.unread };
    },
    async examples({ lang, phrase, own, signal }) {
      const prompt = PROMPTS.get(lang);
      if (prompt === undefined) return { state: 'absent' };
      const opened = await openFor(lang);
      if (opened === null) return { state: 'absent' };
      signal?.throwIfAborted();
      const generated = await generateText(opened.model, {
        system: systemPrompt(prompt),
        messages: [
          { role: 'user', content: prompt.phrase },
          { role: 'assistant', content: prompt.answer },
          { role: 'user', content: `Phrase: ${phrase.text} (${phrase.meaning})` },
        ],
        maxTokens: MAX_TOKENS,
        temperature: 0,
        signal,
      });
      if (generated.state !== 'text') return { state: generated.state };
      const answer = generated.finish === 'length' ? withoutCutLine(generated.text) : generated.text;
      const checked = exampleLines({ answer, lang, phrase: phrase.pattern, own });
      if (!checked.ok) return { state: 'refused', failure: checked.failure };
      return {
        state: 'ok',
        value: checked.text.split('\n').map((text) => ({ kind: 'example', words: [phrase.text], text })),
        modelId: opened.model.modelId,
        unread: opened.unread,
      };
    },
  };
}
