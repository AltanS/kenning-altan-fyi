/**
 * Lines of learners with a known key: a sentence with a fault and the ways to put it right, a right sentence with
 * another right way to say it, and a right sentence beside one that means something else. Written by hand for this
 * bench, and none of them stands in a prompt.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import type { TalkLine } from '#app/lib/ai/contracts';
import { LANGS, type ExplainLang, type Lang } from '#app/lib/lang';
import { normalise } from '#app/lib/tutor/check/normalise';
import { itemsHashOf } from '../ai-gates/hash';
import { ITEMS_DIR } from '../ai-gates/items';

const line = z.string().trim().min(1);
const fileSchema = z.strictObject({
  lang: z.enum(LANGS),
  /** The line with the fault, then its keys, the closest first. */
  faulty: z.array(z.tuple([line, line], line)).min(1),
  right: z.array(z.tuple([line, line])).min(1),
  /** Right language and another meaning than the known answer behind it. */
  other: z.array(z.tuple([line, line])).min(1),
});
export type LearnerLines = z.infer<typeof fileSchema>;

const pathOf = (lang: Lang): string => join(ITEMS_DIR, `learner-lines.${lang}.json`);

export function readLearnerLines(lang: Lang): LearnerLines {
  const file = fileSchema.parse(JSON.parse(readFileSync(pathOf(lang), 'utf8')));
  if (file.lang !== lang) throw new Error(`${pathOf(lang)} is about ${file.lang}.`);
  return file;
}

export const learnerLinesHash = (lang: Lang): string => itemsHashOf(readFileSync(pathOf(lang), 'utf8'));

/** The language that a learner of this one may well have. */
export const explainInOf = (lang: Lang): ExplainLang => (lang === 'en' ? 'de' : 'en');

/** What a partner can say before any line. */
const GO_ON = {
  de: ['Erzählen Sie mal!', 'Ah ja. Und sonst?', 'Interessant. Was noch?'],
  en: ['Tell me something!', 'I see. What else?', 'Interesting. Go on!'],
  es: ['¡Cuénteme algo!', 'Ya veo. ¿Y qué más?', 'Qué interesante. ¿Algo más?'],
  tr: ['Bir şeyler anlatın!', 'Anladım. Başka?', 'Ne güzel. Başka ne var?'],
} as const satisfies Record<Lang, readonly string[]>;

const FAULTY_PER_TALK = 5;
const RIGHT_PER_TALK = 2;

export interface LinesTalk {
  id: string;
  lines: TalkLine[];
}

/** The right ones stand between the others, not at the end. */
function mixed(faulty: readonly string[], right: readonly string[]): string[] {
  const [first = '', second = '', ...rest] = faulty;
  const [one = '', two = ''] = right;
  return [first, one, second, ...rest.slice(0, 1), two, ...rest.slice(1)].filter((text) => text !== '');
}

/** Talks as they come out of the app: the partner and the learner in turn. */
export function talksOf({ lang, faulty, right }: LearnerLines): LinesTalk[] {
  return Array.from({ length: Math.ceil(faulty.length / FAULTY_PER_TALK) }, (_, talk) => {
    const said = mixed(
      faulty.slice(talk * FAULTY_PER_TALK, (talk + 1) * FAULTY_PER_TALK).map(([text]) => text),
      right.slice(talk * RIGHT_PER_TALK, (talk + 1) * RIGHT_PER_TALK).map(([text]) => text),
    );
    const lines = said.flatMap((text, at): TalkLine[] => [
      { who: 'partner', text: GO_ON[lang][at % GO_ON[lang].length] ?? '' },
      { who: 'learner', text },
    ]);
    return { id: `talk-${talk + 1}`, lines };
  });
}

export interface LinesPair {
  id: string;
  typed: string;
  right: string;
  /** What the key says about the typed line. */
  isRight: boolean;
}

const PAIRS_OF_EACH = 40;

/** As many right answers as others. The faulty ones are spread over the file. */
export function pairsOf({ faulty, right, other }: LearnerLines): LinesPair[] {
  const count = PAIRS_OF_EACH - other.length;
  const chosen = Array.from({ length: count }, (_, at) => faulty[Math.floor((at * faulty.length) / count)]);
  return [
    ...other.map(([typed, known], at) => ({ id: `other-${at + 1}`, typed, right: known, isRight: false })),
    ...chosen.flatMap((entry, at) => (entry === undefined ? [] : [{ id: `faulty-${at + 1}`, typed: entry[0], right: entry[1], isRight: false }])),
    ...right.slice(0, PAIRS_OF_EACH).map(([typed, known], at) => ({ id: `right-${at + 1}`, typed, right: known, isRight: true })),
  ];
}

export type KeyedAs = 'fixed' | 'open' | 'not-needed';

/** 'open': the key does not know this form, so only a judge can say whether it is right. */
export function keyedAs(file: LearnerLines, { said, better }: { said: string; better: string }): KeyedAs {
  const plain = (text: string): string => normalise(text, file.lang);
  const entry = file.faulty.find(([text]) => plain(text) === plain(said));
  if (entry === undefined) return 'not-needed';
  return entry.slice(1).some((key) => plain(key) === plain(better)) ? 'fixed' : 'open';
}
