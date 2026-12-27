/** Two new sentences with one phrase of the reader's sentence. */
import type { AskStyle } from '#app/lib/ai/tutor/ask-table';
import type { TutorLevel } from '#app/lib/ai/tutor/contracts';
import type { Lang } from '#app/lib/lang';
import { isShort, LANGUAGE_NAMES, type Prompt } from './move';

export interface ExamplesInput {
  style: AskStyle;
  lang: Lang;
  level: TutorLevel;
  phrase: { text: string; meaning: string };
}

interface Worked {
  phrase: string;
  answer: string;
  /** One rule for the fault that judges found in this language. */
  rule?: string;
}

const WORKED = {
  de: {
    rule: '"Mein", "dein" and "unser" must fit the person: "ich ... mein", "wir ... unser". Food "schmeckt", it does not "gefällt".',
    phrase: 'Phrase: Angst haben vor (to be afraid of)',
    answer: 'Mein Sohn hat Angst vor Hunden.\nHast du Angst vor der Prüfung?',
  },
  en: {
    rule: 'For something that goes on at the moment use "I am doing", not "I do". Use the phrase only with the given meaning.',
    phrase: 'Phrase: be good at (gut sein in)',
    answer: 'My sister is good at maths.\nI am not very good at football.',
  },
  es: {
    phrase: 'Phrase: tener miedo de (to be afraid of)',
    answer: 'Mi hijo tiene miedo de los perros.\n¿Tienes miedo de volar?',
  },
  tr: {
    rule: 'Check vowel harmony and the case that the verb needs.',
    phrase: 'Phrase: korkmak (to be afraid of)',
    answer: 'Oğlum köpeklerden korkuyor.\nSınavdan korkuyor musun?',
  },
} as const satisfies Record<Lang, Worked>;

export function moreExamples({ style, lang, level, phrase }: ExamplesInput): Prompt {
  const worked: Worked = WORKED[lang];
  const system = [
    `Write two short ${LANGUAGE_NAMES[lang]} sentences that use the given phrase, for a learner at level ${isShort(style) ? 'A2' : level}.`,
    'Write what people really say in daily life. Every sentence must be complete, correct and make sense. Do not add words like "now" or "today" only to make a sentence longer.',
    ...(worked.rule === undefined ? [] : [worked.rule]),
    'One sentence per line. No numbers, no translation, no other text.',
  ].join('\n');
  return {
    system,
    messages: [
      { role: 'user', content: worked.phrase },
      { role: 'assistant', content: worked.answer },
      { role: 'user', content: 'Phrase: ' + phrase.text + (phrase.meaning === '' ? '' : ' (' + phrase.meaning + ')') },
    ],
  };
}
