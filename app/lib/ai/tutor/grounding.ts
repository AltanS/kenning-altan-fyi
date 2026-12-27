/**
 * What is looked up before a model is asked about grammar: the rules of the course that fit, and the forms of the
 * words. The model explains these, it does not have to remember them.
 */
import type { TutorReading } from '#app/lib/ai/tutor/content';
import type { TutorAnchor } from '#app/lib/ai/tutor/contracts';
import { missFacts, wordOfAnchor } from '#app/lib/ai/tutor/anchor-facts';
import { fittingUnits, ruleBodyLine, ruleShortLine, ruleTableLine, targetWordsOf } from '#app/lib/ai/tutor/rule-facts';
import { formsLine, wordForms } from '#app/lib/ai/tutor/word-forms';
import type { Concept } from '#app/lib/dictionary/contracts';
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import type { ExplainLang, Lang } from '#app/lib/lang';
import { rulesInLine } from '#app/lib/page/rules-in-line';
import type { TeacherNotesMap, Unit } from '#app/lib/tutor/types';

/** Below the facts of the thing on the screen (100), above everything about the learner. */
const WEIGHT = { short: 99, table: 98, forms: 97, note: 96, body: 95 } as const;
const MOST_TEACHER_NOTES = 2;

/** High-frequency auxiliaries and pronouns skipped for secondary word-note lookup so e.g. "Do you mind?" does not pull the note on "do". */
const STOP_NOTE_WORDS = new Set(
  'a an the i you he she it we they me my your his her our their do does did be am is are was were have has had to of and or not this that ich du er sie es wir ihr mein dein der die das ein eine ist sind haben sein ben sen o biz siz bir ve bu el la los las un una yo tu'.split(
    ' ',
  ),
);

export type GroundedAnchor = Exclude<TutorAnchor, { kind: 'scene' | 'free' | 'week' }>;

export interface GroundLine {
  text: string;
  weight: number;
  /** The unit that the line is from. null for the forms of a word or a word note. */
  unitId: string | null;
}

export interface Grounding {
  lines: GroundLine[];
  hasRule: boolean;
  hasTeacherNote: boolean;
}

interface Subject {
  /** Text of the learned language on the screen. */
  target: string;
  /** Units that the thing itself names. */
  named: string[];
  /** Forms that are known without reading a text. */
  own: string[];
  /** Concept of the anchor word, when known. */
  ownConceptId: string | null;
}

async function subjectOf(reading: TutorReading, anchor: GroundedAnchor, explainIn: ExplainLang, lexicon: Lexicon | null): Promise<Subject> {
  switch (anchor.kind) {
    case 'word': {
      const { concept } = await wordOfAnchor(reading, anchor);
      const line = concept === null ? null : formsLine(concept, anchor.lang, explainIn);
      return { target: '', named: [], own: line === null ? [] : [line], ownConceptId: concept?.id ?? null };
    }
    case 'sentence':
      return { target: anchor.text, named: [], own: [], ownConceptId: null };
    case 'rule':
      return { target: '', named: [anchor.unitId], own: [], ownConceptId: null };
    case 'miss': {
      const { unit, item } = await missFacts(reading, anchor);
      const exercise = item !== null && 'sentence' in item ? item.sentence : '';
      const found = lexicon === null ? [] : [anchor.right];
      return { target: [exercise, ...found].join(' '), named: unit === null ? [] : [unit.id], own: [], ownConceptId: null };
    }
  }
}

function conceptOfWord(lexicon: Lexicon, word: string, lang: Lang): Concept | null {
  const direct = lexicon.words(word, lang)[0]?.concept ?? null;
  if (direct !== null) return direct;
  const inflected = lexicon.forms(word, lang)[0]?.concept ?? null;
  // In German, lowercase function words like "wegen" must not match capitalized noun forms like "Wegen" (der Weg).
  if (inflected !== null && lang === 'de' && inflected.pos === 'noun' && word[0] === word[0]?.toLocaleLowerCase('de')) return null;
  return inflected;
}

function secondaryWordKeys({ text, lang, lexicon, ownConceptId }: { text: string; lang: Lang; lexicon: Lexicon | null; ownConceptId: string | null }): string[] {
  if (lexicon === null || text === '') return [];
  const tokens = targetWordsOf(text)
    .split(/[^\p{L}]+/u)
    .filter((token) => token.length > 1 && !STOP_NOTE_WORDS.has(token.toLocaleLowerCase('en')));
  const found = tokens.map((token) => conceptOfWord(lexicon, token, lang));
  const ids = [...new Set(found.flatMap((concept) => (concept === null || concept.id === ownConceptId ? [] : [concept.id])))];
  return ids.map((id) => 'word:' + id);
}

function teacherNoteLines(input: {
  notesMap: TeacherNotesMap | null;
  explainIn: ExplainLang;
  ownConceptId: string | null;
  unit: Unit | undefined;
  otherKeys: readonly string[];
}): GroundLine[] {
  const { notesMap, explainIn, ownConceptId, unit, otherKeys } = input;
  if (notesMap === null) return [];
  const candidates: { key: string; unitId: string | null }[] = [
    ...(ownConceptId === null ? [] : [{ key: 'word:' + ownConceptId, unitId: null }]),
    ...(unit === undefined ? [] : [{ key: 'unit:' + unit.id, unitId: unit.id }]),
    ...otherKeys.map((key) => ({ key, unitId: null })),
  ];
  const lines: GroundLine[] = [];
  const seen = new Set<string>();
  for (const { key, unitId } of candidates) {
    if (lines.length >= MOST_TEACHER_NOTES || seen.has(key)) continue;
    const text = notesMap[key]?.[explainIn];
    if (text === undefined) continue;
    seen.add(key);
    lines.push({ text, weight: WEIGHT.note, unitId });
  }
  return lines;
}

export async function groundQuestion(reading: TutorReading, { anchor, question, explainIn }: { anchor: GroundedAnchor; question: string | null; explainIn: ExplainLang }): Promise<Grounding> {
  const { lang } = anchor;
  const [lexicon, { units }, notesMap] = await Promise.all([
    reading.content.lexicon(),
    reading.content.units(lang),
    reading.content.teacherNotes?.(lang) ?? Promise.resolve(null),
  ]);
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
  const hasUnitNote = found[0] !== undefined && notesMap?.['unit:' + found[0].id]?.[explainIn] !== undefined;
  // On a rule question with its own unit note, skip unrelated noun notes from example sentences.
  // On a miss (empty question), look up the right answer word alongside the unit note.
  const secondaryText = anchor.kind === 'rule' && hasUnitNote ? '' : anchor.kind === 'miss' ? anchor.right : asked;
  const otherKeys = secondaryWordKeys({ text: secondaryText, lang, lexicon, ownConceptId: subject.ownConceptId });
  const teacherLines = teacherNoteLines({ notesMap, explainIn, ownConceptId: subject.ownConceptId, unit: found[0], otherKeys });
  return {
    lines: [...found.flatMap(linesOf), ...forms.map((text): GroundLine => ({ text, weight: WEIGHT.forms, unitId: null })), ...teacherLines],
    hasRule: found.length > 0,
    hasTeacherNote: teacherLines.length > 0,
  };
}
