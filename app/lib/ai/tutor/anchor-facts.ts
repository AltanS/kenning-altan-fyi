/** The facts about the thing on the screen, as short lines. They weigh the most on the learner card. */
import type { Concept } from '#app/lib/dictionary/contracts';
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import type { TutorReading } from '#app/lib/ai/tutor/content';
import type { TutorAnchor, WeekLesson } from '#app/lib/ai/tutor/contracts';
import { unmarked } from '#app/lib/ai/tutor/marked-text';
import { plain, type ExplainLang, type Lang } from '#app/lib/lang';
import { rulesInLine } from '#app/lib/page/rules-in-line';
import type { LearnerItem } from '#app/lib/store/ports';
import { unitIdOfKey } from '#app/lib/tutor/plan/item-key';
import type { ErrorTag, ExerciseItem, Unit } from '#app/lib/tutor/types';

export type AnchorOf<Kind extends TutorAnchor['kind']> = Extract<TutorAnchor, { kind: Kind }>;

export interface WordOfAnchor {
  concept: Concept | null;
  row: LearnerItem | null;
}

export async function wordOfAnchor({ store, content }: TutorReading, anchor: AnchorOf<'word'>): Promise<WordOfAnchor & { lexicon: Lexicon | null }> {
  const [lexicon, rows] = await Promise.all([content.lexicon(), store.rows.items.list()]);
  const row = rows.find(({ id }) => id === anchor.itemId) ?? null;
  const conceptId = anchor.conceptId ?? row?.conceptId ?? null;
  const concept = conceptId === null ? (lexicon?.words(anchor.lemma, anchor.lang)[0]?.concept ?? null) : (lexicon?.concept(conceptId) ?? null);
  return { concept, row, lexicon };
}

/** "das Schloss": a noun stands with its article where the language has one. */
export function headOfWord(concept: Concept, lang: Lang): string {
  const { article, lemma } = concept.words[lang];
  return article === undefined ? lemma : article + ' ' + lemma;
}

export interface MissFacts {
  unit: Unit | null;
  tag: ErrorTag | null;
  item: ExerciseItem | null;
}

export async function missFacts({ content }: Pick<TutorReading, 'content'>, anchor: AnchorOf<'miss'>): Promise<MissFacts> {
  const { units, tags } = await content.units(anchor.lang);
  const tag = tags.find(({ id }) => id === anchor.errorTag) ?? null;
  // A miss of a word card has no unit of its own. The tag of the miss says where its rule is at home.
  const unitId = tag?.unit ?? unitIdOfKey(anchor.itemKey);
  const item = units.flatMap((unit) => unit.items).find(({ id }) => id === anchor.exerciseId) ?? null;
  return { unit: units.find(({ id }) => id === unitId) ?? null, tag, item };
}

const sentenceOf = (item: ExerciseItem | null): string | null => (item !== null && 'sentence' in item ? item.sentence : null);

async function wordLines(reading: TutorReading, anchor: AnchorOf<'word'>): Promise<string[]> {
  const { concept, row } = await wordOfAnchor(reading, anchor);
  const lines = ['Word: ' + (concept === null ? anchor.lemma : headOfWord(concept, anchor.lang))];
  const meaning = row?.gloss || (concept === null || row === null ? '' : concept.words[row.glossLang].lemma);
  if (meaning !== '') lines.push('Meaning: ' + meaning);
  if (concept !== null) {
    const explain = await reading.store.rows.profile.list().then((rows) => rows.find((profile) => profile.kind === 'person')?.explainIn ?? 'en');
    if (meaning === '') lines.push('Meaning: ' + concept.words[explain].lemma);
    lines.push('Part of speech: ' + concept.pos);
    const forms = Object.entries(concept.words[anchor.lang].forms).map(([slot, form]) => slot + ' ' + plain(form));
    if (forms.length > 0) lines.push('Forms: ' + forms.join('; '));
    lines.push('Example: ' + concept.example[anchor.lang]);
  }
  if (row?.context) lines.push('The learner opened it in: ' + row.context);
  return lines;
}

async function sentenceLines({ content }: TutorReading, anchor: AnchorOf<'sentence'>, explainIn: ExplainLang): Promise<string[]> {
  const [lexicon, { units }] = await Promise.all([content.lexicon(), content.units(anchor.lang)]);
  const rules = lexicon === null ? [] : rulesInLine({ text: anchor.text, lang: anchor.lang, lexicon, units });
  return [
    'Sentence: ' + anchor.text,
    'Translation (' + anchor.translationLang + '): ' + anchor.translation,
    ...rules.map((unit) => 'Rule in it, ' + unit.title[explainIn] + ': ' + unit.rule.short[explainIn]),
  ];
}

async function ruleLines({ content }: TutorReading, anchor: AnchorOf<'rule'>, explainIn: ExplainLang): Promise<string[]> {
  const { units } = await content.units(anchor.lang);
  const unit = units.find(({ id }) => id === anchor.unitId);
  if (unit === undefined) return [];
  const { short, body, examples } = unit.rule;
  return [
    'Rule, ' + unit.title[explainIn] + ': ' + short[explainIn],
    'The rule card says: ' + body[explainIn],
    ...examples.map(({ target, gloss }) => 'Example: ' + plain(target) + (gloss[explainIn] === undefined ? '' : ' = ' + gloss[explainIn])),
  ];
}

async function missLines(reading: TutorReading, anchor: AnchorOf<'miss'>, explainIn: ExplainLang): Promise<string[]> {
  const { unit, tag, item } = await missFacts(reading, anchor);
  const exercise = sentenceOf(item);
  const rule = tag?.say[explainIn] ?? unit?.rule.short[explainIn];
  return [
    ...(exercise === null ? [] : ['Exercise: ' + exercise]),
    'Right answer: ' + anchor.right,
    ...(rule === undefined ? [] : ['The rule behind this mistake: ' + rule]),
    ...(item?.why === undefined ? [] : ['About this exercise: ' + item.why[explainIn]]),
  ];
}

export async function weekLines({ content }: Pick<TutorReading, 'content'>, week: WeekLesson, explainIn: ExplainLang): Promise<string[]> {
  const { units, tags } = await content.units(week.lang);
  return week.topics.flatMap(({ unitId, errorTag, misses }) => {
    const unit = units.find(({ id }) => id === unitId);
    if (unit === undefined) return [];
    const rule = tags.find(({ id }) => id === errorTag)?.say[explainIn] ?? unit.rule.short[explainIn];
    return ['Missed ' + misses + ' times, ' + unit.title[explainIn] + ': ' + rule];
  });
}

export interface AnchorFactsInput {
  reading: TutorReading;
  anchor: TutorAnchor;
  explainIn: ExplainLang;
  week: () => Promise<WeekLesson | null>;
}

/** Rule texts carry the notation of the cards, which a model is not to copy. */
export async function anchorLines(input: AnchorFactsInput): Promise<string[]> {
  return (await linesOfAnchor(input)).map(unmarked);
}

async function linesOfAnchor({ reading, anchor, explainIn, week }: AnchorFactsInput): Promise<string[]> {
  switch (anchor.kind) {
    case 'word':
      return wordLines(reading, anchor);
    case 'sentence':
      return sentenceLines(reading, anchor, explainIn);
    case 'rule':
      return ruleLines(reading, anchor, explainIn);
    case 'miss':
      return missLines(reading, anchor, explainIn);
    case 'week': {
      const lesson = await week();
      return lesson === null ? [] : weekLines(reading, lesson, explainIn);
    }
    case 'free':
      return anchor.topic === null ? [] : ['The learner wants to talk about: ' + anchor.topic];
    case 'scene':
      return [];
  }
}
