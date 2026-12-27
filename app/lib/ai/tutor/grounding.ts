/**
 * What is looked up before a model is asked about grammar: the rules of the course that fit, and the forms of the
 * words. The model explains these, it does not have to remember them.
 */
import type { TutorReading } from '#app/lib/ai/tutor/content';
import type { TutorAnchor } from '#app/lib/ai/tutor/contracts';
import { missFacts, wordOfAnchor } from '#app/lib/ai/tutor/anchor-facts';
import { fittingUnits, ruleBodyLine, ruleShortLine, ruleTableLine, targetWordsOf } from '#app/lib/ai/tutor/rule-facts';
import { formsLine, wordForms } from '#app/lib/ai/tutor/word-forms';
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import type { ExplainLang } from '#app/lib/lang';
import { rulesInLine } from '#app/lib/page/rules-in-line';
import type { Unit } from '#app/lib/tutor/types';

/** Below the facts of the thing on the screen (100), above everything about the learner. */
const WEIGHT = { short: 99, table: 98, forms: 97, body: 95 } as const;

export type GroundedAnchor = Exclude<TutorAnchor, { kind: 'scene' | 'free' | 'week' }>;

export interface GroundLine {
  text: string;
  weight: number;
  /** The unit that the line is from. null for the forms of a word. */
  unitId: string | null;
}

export interface Grounding {
  lines: GroundLine[];
  hasRule: boolean;
}

interface Subject {
  /** Text of the learned language on the screen. */
  target: string;
  /** Units that the thing itself names. */
  named: string[];
  /** Forms that are known without reading a text. */
  own: string[];
}

async function subjectOf(reading: TutorReading, anchor: GroundedAnchor, explainIn: ExplainLang, lexicon: Lexicon | null): Promise<Subject> {
  switch (anchor.kind) {
    case 'word': {
      const { concept } = await wordOfAnchor(reading, anchor);
      const line = concept === null ? null : formsLine(concept, anchor.lang, explainIn);
      return { target: '', named: [], own: line === null ? [] : [line] };
    }
    case 'sentence':
      return { target: anchor.text, named: [], own: [] };
    case 'rule':
      return { target: '', named: [anchor.unitId], own: [] };
    case 'miss': {
      const { unit, item } = await missFacts(reading, anchor);
      const exercise = item !== null && 'sentence' in item ? item.sentence : '';
      const found = lexicon === null ? [] : [anchor.right];
      return { target: [exercise, ...found].join(' '), named: unit === null ? [] : [unit.id], own: [] };
    }
  }
}

export async function groundQuestion(reading: TutorReading, { anchor, question, explainIn }: { anchor: GroundedAnchor; question: string | null; explainIn: ExplainLang }): Promise<Grounding> {
  const { lang } = anchor;
  const [lexicon, { units }] = await Promise.all([reading.content.lexicon(), reading.content.units(lang)]);
  const subject = await subjectOf(reading, anchor, explainIn, lexicon);
  const asked = question ?? '';
  const read = (text: string) => (lexicon === null ? null : wordForms({ text, lang, explainIn, lexicon }));
  // The words that the learner asks about get their whole table. A word that only stands on the screen gets what
  // form it is: a table of each word of a sentence buries the question.
  const inQuestion = read(targetWordsOf(asked));
  const onScreen = read(subject.target);
  const slots = new Set([...(inQuestion?.slots ?? []), ...(onScreen?.slots ?? [])]);
  const inSentence = lexicon === null ? [] : rulesInLine({ text: subject.target, lang, lexicon, units }).map(({ id }) => id);
  const found = fittingUnits({ units, question: asked, named: subject.named, slots, inSentence });
  const linesOf = (unit: Unit): GroundLine[] => {
    // Table and long text only when the thing on the screen is the rule. Measured: elsewhere they bury the question.
    const whole = anchor.kind === 'rule' && subject.named.includes(unit.id);
    const table = whole ? ruleTableLine(unit, explainIn) : null;
    return [
      { text: ruleShortLine(unit, explainIn), weight: WEIGHT.short, unitId: unit.id },
      ...(table === null ? [] : [{ text: table, weight: WEIGHT.table, unitId: unit.id }]),
      ...(whole ? [{ text: ruleBodyLine(unit, explainIn), weight: WEIGHT.body, unitId: unit.id }] : []),
    ];
  };
  const notes = [...(inQuestion?.notes ?? []), ...(onScreen?.notes ?? [])];
  const forms = [...new Set([...notes, ...subject.own, ...(inQuestion?.tables ?? [])])];
  return {
    lines: [...found.flatMap(linesOf), ...forms.map((text): GroundLine => ({ text, weight: WEIGHT.forms, unitId: null }))],
    hasRule: found.length > 0,
  };
}
