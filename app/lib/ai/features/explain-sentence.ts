/** "Explain this sentence": the model matches the parts of a sentence with the parts of its translation. */
import type { ChatMessage, SentenceNote } from '#app/lib/ai/contracts';
import { hasMisleadingPart } from '#app/lib/ai/features/explain-sentence/check-parts';
import { generateText, openModel, type FeatureAnswer, type FeatureDeps } from '#app/lib/ai/features/feature';
import { matchedParts } from '#app/lib/ai/lm/guards';
import { pairKey, type Lang, type PairKey } from '#app/lib/lang';

export interface PartsRequest {
  sentence: string;
  lang: Lang;
  translation: string;
  translationLang: Lang;
  signal?: AbortSignal;
}

export interface ExplainSentence {
  /** null: no control on the screen (closed gate, no model, a pair without a prompt). */
  open(pair: { lang: Lang; translationLang: Lang }): Promise<{ unread: boolean } | null>;
  parts(request: PartsRequest): Promise<FeatureAnswer<SentenceNote[]>>;
}

const MAX_TOKENS = 110;
const MAX_SENTENCE = 200;

const NAMES = { de: 'German', en: 'English', es: 'Spanish', tr: 'Turkish' } as const satisfies Record<Lang, string>;

interface Example {
  user: string;
  answer: string;
}

/** The wording of the blind test (DESIGN.md 10.1). A pair with no worked example was never measured. */
const EXAMPLES = new Map<PairKey, Example>([
  [
    'de-en',
    {
      user: 'German: Mir ist kalt, ich ziehe eine Jacke an.\nEnglish: I am cold, I am putting on a jacket.',
      answer: 'Mir ist kalt = I am cold\nich ziehe ... an = I am putting on\neine Jacke = a jacket',
    },
  ],
  [
    'es-en',
    {
      user: 'Spanish: Tengo hambre, vamos a comer.\nEnglish: I am hungry, let us eat.',
      answer: 'Tengo hambre = I am hungry\nvamos a comer = let us eat',
    },
  ],
  [
    'es-de',
    {
      user: 'Spanish: Tengo hambre, vamos a comer.\nGerman: Ich habe Hunger, lass uns essen.',
      answer: 'Tengo hambre = Ich habe Hunger\nvamos a comer = lass uns essen',
    },
  ],
  [
    'en-de',
    {
      user: 'English: I am cold, I am putting on a jacket.\nGerman: Mir ist kalt, ich ziehe eine Jacke an.',
      answer: 'I am cold = Mir ist kalt\nI am putting on = ich ziehe ... an\na jacket = eine Jacke',
    },
  ],
  [
    'tr-en',
    {
      user: 'Turkish: Üşüyorum, ceketimi giyiyorum.\nEnglish: I am cold, I am putting on my jacket.',
      answer: 'Üşüyorum = I am cold\nceketimi = my jacket\ngiyiyorum = I am putting on',
    },
  ],
  [
    'tr-de',
    {
      user: 'Turkish: Üşüyorum, ceketimi giyiyorum.\nGerman: Mir ist kalt, ich ziehe meine Jacke an.',
      answer: 'Üşüyorum = Mir ist kalt\nceketimi = meine Jacke\ngiyiyorum = ich ziehe ... an',
    },
  ],
  [
    'de-tr',
    {
      user: 'German: Mir ist kalt, ich ziehe meine Jacke an.\nTurkish: Üşüyorum, ceketimi giyiyorum.',
      answer: 'Mir ist kalt = Üşüyorum\nich ziehe ... an = giyiyorum\nmeine Jacke = ceketimi',
    },
  ],
  // The tr-en example turned around, with the parts in the order of the English sentence.
  [
    'en-tr',
    {
      user: 'English: I am cold, I am putting on my jacket.\nTurkish: Üşüyorum, ceketimi giyiyorum.',
      answer: 'I am cold = Üşüyorum\nI am putting on = giyiyorum\nmy jacket = ceketimi',
    },
  ],
]);

function systemPrompt({ lang, translationLang }: { lang: Lang; translationLang: Lang }): string {
  return (
    'You match the parts of a sentence with the parts of its translation.\n' +
    `Write one line for each part: words copied from the ${NAMES[lang]} sentence = words copied from the ${NAMES[translationLang]} sentence\n` +
    'Keep words together that only make sense together, for example a verb with its preposition or a fixed phrase. If a verb is split, write both parts with ... between them.\n' +
    'Copy exactly. Write at most 6 lines. Write nothing else.'
  );
}

function messagesFor(example: Example, request: PartsRequest): ChatMessage[] {
  const { lang, translationLang, sentence, translation } = request;
  return [
    { role: 'user', content: example.user },
    { role: 'assistant', content: example.answer },
    { role: 'user', content: `${NAMES[lang]}: ${sentence}\n${NAMES[translationLang]}: ${translation}` },
  ];
}

/** The token limit cuts the last line in the middle, and half a part must not be judged as a whole one. */
const withoutCutLine = (answer: string) => answer.split('\n').slice(0, -1).join('\n');

function noteOf(line: string): SentenceNote {
  const [words, text] = line.split(' = ');
  return { kind: 'part', words: [words], text };
}

export function createExplainSentence(deps: FeatureDeps): ExplainSentence {
  const openFor = (lang: Lang, translationLang: Lang) =>
    openModel(deps, { feature: 'explain-sentence', target: lang, source: translationLang });

  return {
    async open({ lang, translationLang }) {
      if (!EXAMPLES.has(pairKey(lang, translationLang))) return null;
      const opened = await openFor(lang, translationLang);
      return opened === null ? null : { unread: opened.unread };
    },
    async parts(request) {
      const { sentence, lang, translation, translationLang, signal } = request;
      const example = EXAMPLES.get(pairKey(lang, translationLang));
      if (example === undefined) return { state: 'absent' };
      const opened = await openFor(lang, translationLang);
      if (opened === null) return { state: 'absent' };
      if (sentence.length > MAX_SENTENCE) return { state: 'refused', failure: 'too-long' };
      signal?.throwIfAborted();
      const generated = await generateText(opened.model, {
        system: systemPrompt(request),
        messages: messagesFor(example, request),
        maxTokens: MAX_TOKENS,
        temperature: 0,
        signal,
      });
      if (generated.state !== 'text') return { state: generated.state };
      const answer = generated.finish === 'length' ? withoutCutLine(generated.text) : generated.text;
      const checked = matchedParts({ answer, sentence, translation });
      if (!checked.ok) return { state: 'refused', failure: checked.failure };
      if (hasMisleadingPart({ lines: checked.text, sentence, translation, lang, translationLang })) {
        return { state: 'refused', failure: 'not-in-sentence' };
      }
      return {
        state: 'ok',
        value: checked.text.split('\n').map(noteOf),
        modelId: opened.model.modelId,
        unread: opened.unread,
      };
    },
  };
}
