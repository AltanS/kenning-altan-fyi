/**
 * Two new sentences with one phrase of the reader's sentence. A small model reads each of its sentences once more by
 * itself, and one that it would then write in another way is not shown. In Turkish that found half of its faults.
 */
import type { GuardFailure } from '#app/lib/ai/contracts';
import { exampleLines, wordsOf } from '#app/lib/ai/lm/guards';
import type { AskStyle } from '#app/lib/ai/tutor/ask-table';
import type { TutorLevel } from '#app/lib/ai/tutor/contracts';
import type { Lang } from '#app/lib/lang';
import { askOneSentence, readOneSentence } from './corrections';
import { isShort, LANGUAGE_NAMES, type Prompt } from './move';
import { withItsCase } from './turkish-cases';

export interface ExamplesInput {
  style: AskStyle;
  lang: Lang;
  level: TutorLevel;
  phrase: { text: string; meaning: string };
}

interface Worked {
  phrase: ExamplesInput['phrase'];
  answer: string;
  /** One rule for the fault that judges found in this language. */
  rule?: string;
}

const WORKED = {
  de: {
    rule: '"Mein", "dein" and "unser" must fit the person: "ich ... mein", "wir ... unser". Food "schmeckt", it does not "gefällt".',
    phrase: { text: 'Angst haben vor', meaning: 'to be afraid of' },
    answer: 'Mein Sohn hat Angst vor Hunden.\nHast du Angst vor der Prüfung?',
  },
  en: {
    rule: 'For something that goes on at the moment use "I am doing", not "I do". Use the phrase only with the given meaning.',
    phrase: { text: 'be good at', meaning: 'gut sein in' },
    answer: 'My sister is good at maths.\nI am not very good at football.',
  },
  es: {
    phrase: { text: 'tener miedo de', meaning: 'to be afraid of' },
    answer: 'Mi hijo tiene miedo de los perros.\n¿Tienes miedo de volar?',
  },
  tr: {
    rule: 'Check vowel harmony and the case that the verb needs. How a person feels is "kendimi iyi hissediyorum", never without "kendimi" or "kendini".',
    phrase: { text: 'korkmak', meaning: 'to be afraid of' },
    answer: 'Oğlum köpeklerden korkuyor.\nSınavdan korkuyor musun?',
  },
} as const satisfies Record<Lang, Worked>;

function question(lang: Lang, { text, meaning }: ExamplesInput['phrase']): string {
  const phrase = 'Phrase: ' + text + (meaning === '' ? '' : ' (' + meaning + ')');
  const pattern = lang === 'tr' ? withItsCase(text) : null;
  return pattern === null ? phrase : phrase + '\nUsed as: ' + pattern;
}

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
      { role: 'user', content: question(lang, worked.phrase) },
      { role: 'assistant', content: worked.answer },
      { role: 'user', content: question(lang, phrase) },
    ],
  };
}

const EXAMPLES = 2;
/** Room for one sentence, or for "OK". */
const READ_AGAIN_TOKENS = 90;

type Asked = Prompt & { maxTokens: number; temperature: number };
type Answered = { ok: true; text: string; finish: 'stop' | 'length' };
type Stopped<Problem> = { ok: false; problem: Problem };

export interface ExamplesRun<Problem> extends ExamplesInput {
  /** Finds any form of the phrase in a sentence. */
  pattern: RegExp;
  /** The sentence of the reader, which is no new example. */
  own: string;
  ask: (request: Asked) => Promise<Answered | Stopped<Problem>>;
}

type Found<Problem> = { ok: true; lines: string[] } | { ok: false; failure: GuardFailure } | Stopped<Problem>;

/** The limit cuts the last line in the middle. */
const wholeLines = ({ text, finish }: Answered): string =>
  finish === 'length' ? text.split('\n').slice(0, -1).join('\n') : text;

const isSameSentence = (a: string, b: string): boolean => wordsOf(a).join(' ') === wordsOf(b).join(' ');

/** The lines that the model leaves as they are when it is asked whether they are correct. */
async function readAgain<Problem>(
  lines: readonly string[],
  { ask, lang, level }: ExamplesRun<Problem>,
): Promise<{ ok: true; lines: string[] } | Stopped<Problem>> {
  const kept: string[] = [];
  for (const line of lines) {
    const answer = await ask({
      ...askOneSentence({ lang, level }, { text: line, before: '' }),
      maxTokens: READ_AGAIN_TOKENS,
      temperature: 0,
    });
    if (!answer.ok) return answer;
    const better = readOneSentence(answer.text);
    if (better === null || isSameSentence(better, line)) kept.push(line);
  }
  return { ok: true, lines: kept };
}

/** Asks until there are two, at most as often as the row has temperatures. */
export async function findExamples<Problem>(run: ExamplesRun<Problem>): Promise<Found<Problem>> {
  const { style, lang, pattern, own, ask } = run;
  const found: string[] = [];
  let failure: GuardFailure = 'empty';
  for (const temperature of [style.temperature, style.againTemperature]) {
    if (temperature === null || found.length >= EXAMPLES) break;
    const answer = await ask({ ...moreExamples(run), maxTokens: style.maxTokens, temperature });
    if (!answer.ok) return answer;
    const checked = exampleLines({ answer: wholeLines(answer), lang, phrase: pattern, own });
    if (!checked.ok) {
      failure = checked.failure;
      continue;
    }
    const lines = checked.text.split('\n').filter((line) => found.every((other) => !isSameSentence(line, other)));
    // Only a row with a second try: elsewhere a sentence that is not shown would leave a gap.
    const read = style.againTemperature === null ? { ok: true as const, lines } : await readAgain(lines, run);
    if (!read.ok) return read;
    found.push(...read.lines);
  }
  return found.length === 0 ? { ok: false, failure } : { ok: true, lines: found.slice(0, EXAMPLES) };
}
