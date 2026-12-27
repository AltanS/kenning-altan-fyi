/**
 * "Explain this sentence": the model matches the parts of a sentence with the parts of its translation.
 * The wording is the one of the blind test, so app/lib/ai/features/explain-sentence.ts takes it from here.
 */
import type { ChatMessage } from '#app/lib/ai/contracts';
import { pairKey, type Lang, type PairKey } from '#app/lib/lang';
import { LANGUAGE_NAMES, type Prompt } from './move';

export interface PartsInput {
  sentence: string;
  lang: Lang;
  translation: string;
  translationLang: Lang;
}

interface Example {
  user: string;
  answer: string;
}

/** A pair with no worked example was never measured. */
export const PART_EXAMPLES: ReadonlyMap<PairKey, Example> = new Map<PairKey, Example>([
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

export function partsSystem({ lang, translationLang }: Pick<PartsInput, 'lang' | 'translationLang'>): string {
  return (
    'You match the parts of a sentence with the parts of its translation.\n' +
    `Write one line for each part: words copied from the ${LANGUAGE_NAMES[lang]} sentence = words copied from the ${LANGUAGE_NAMES[translationLang]} sentence\n` +
    'Keep words together that only make sense together, for example a verb with its preposition or a fixed phrase. If a verb is split, write both parts with ... between them.\n' +
    'Copy exactly. Write at most 6 lines. Write nothing else.'
  );
}

export function partsMessages(example: Example, input: PartsInput): ChatMessage[] {
  const { lang, translationLang, sentence, translation } = input;
  return [
    { role: 'user', content: example.user },
    { role: 'assistant', content: example.answer },
    { role: 'user', content: `${LANGUAGE_NAMES[lang]}: ${sentence}\n${LANGUAGE_NAMES[translationLang]}: ${translation}` },
  ];
}

/** null: this pair of languages has no worked example. */
export function sentenceParts(input: PartsInput): Prompt | null {
  const example = PART_EXAMPLES.get(pairKey(input.lang, input.translationLang));
  return example === undefined ? null : { system: partsSystem(input), messages: partsMessages(example, input) };
}
