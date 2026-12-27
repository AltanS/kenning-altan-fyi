/** The written voice: the word list, the rule cards, the texts of the error tags. It needs no model and no network. */
import { headOfWord, missFacts, wordOfAnchor, type AnchorOf } from '#app/lib/ai/tutor/anchor-facts';
import { readExplainLang, type TutorReading } from '#app/lib/ai/tutor/content';
import type { ReadWeek, TutorAnchor, TutorBlock } from '#app/lib/ai/tutor/contracts';
import type { ExplainLang } from '#app/lib/lang';
import { rulesInLine } from '#app/lib/page/rules-in-line';
import { slotLabel, type SlotLabel } from '#app/lib/page/slot-label';
import type { Unit } from '#app/lib/tutor/types';

export interface WrittenDeps extends TutorReading {
  readWeek: ReadWeek;
  now: () => number;
  /** What a form is, in the words of the app: "plural", "present, ich". */
  slotText: (label: SlotLabel, explainIn: ExplainLang) => string;
}

type Source = Extract<TutorBlock, { kind: 'written' }>['from'];

const inBraces = (text: string): string => '{' + text + '}';
/** The bars of an example stay: they ink the part to look at. */
const unmarkedBraces = (text: string): string => text.replaceAll(/[{}]/gu, '');
const block = (from: Source, text: string, unitId: string | null = null): TutorBlock => ({ kind: 'written', from, text, unitId });
const shortRule = (unit: Unit, explainIn: ExplainLang): TutorBlock => block('rule-card', unit.rule.short[explainIn], unit.id);

async function wordBlocks(deps: WrittenDeps, anchor: AnchorOf<'word'>, explainIn: ExplainLang): Promise<TutorBlock[]> {
  const { concept, row } = await wordOfAnchor(deps, anchor);
  if (concept === null) return row === null || row.gloss === '' ? [] : [block('word-list', inBraces(row.lemma) + ' = ' + row.gloss)];
  const { lang } = anchor;
  const meaningLang = row?.glossLang ?? explainIn;
  const forms = Object.entries(concept.words[lang].forms).map(([slot, form]) => {
    const label = slotLabel(lang, slot);
    return block('word-list', inBraces(form) + (label === null ? '' : ' ' + deps.slotText(label, explainIn)));
  });
  return [
    block('word-list', inBraces(headOfWord(concept, lang)) + ' = ' + concept.words[meaningLang].lemma),
    ...forms,
    block('sentence-bank', inBraces(concept.example[lang]) + ' = ' + concept.example[meaningLang]),
  ];
}

async function sentenceBlocks({ content }: WrittenDeps, anchor: AnchorOf<'sentence'>, explainIn: ExplainLang): Promise<TutorBlock[]> {
  const [lexicon, { units }] = await Promise.all([content.lexicon(), content.units(anchor.lang)]);
  if (lexicon === null) return [];
  return rulesInLine({ text: anchor.text, lang: anchor.lang, lexicon, units }).map((unit) => shortRule(unit, explainIn));
}

async function ruleBlocks({ content }: WrittenDeps, anchor: AnchorOf<'rule'>, explainIn: ExplainLang): Promise<TutorBlock[]> {
  const unit = (await content.units(anchor.lang)).units.find(({ id }) => id === anchor.unitId);
  if (unit === undefined) return [];
  const { short, body, examples } = unit.rule;
  const example = (target: string, meaning: string | undefined): string => '{' + unmarkedBraces(target) + '}' + (meaning === undefined ? '' : ' = ' + meaning);
  return [
    block('rule-card', short[explainIn], unit.id),
    block('rule-card', body[explainIn], unit.id),
    ...examples.map(({ target, gloss }) => block('rule-card', example(target, gloss[explainIn]), unit.id)),
  ];
}

async function missBlocks(deps: WrittenDeps, anchor: AnchorOf<'miss'>, explainIn: ExplainLang): Promise<TutorBlock[]> {
  const { unit, tag, item } = await missFacts(deps, anchor);
  const said = [
    ...(tag === null ? [] : [block('error-tag', tag.say[explainIn], tag.unit)]),
    ...(item?.why === undefined ? [] : [block('item-why', item.why[explainIn], unit?.id ?? null)]),
  ];
  return said.length > 0 || unit === null ? said : [shortRule(unit, explainIn)];
}

async function weekBlocks({ content, readWeek, now }: WrittenDeps, explainIn: ExplainLang): Promise<TutorBlock[]> {
  const week = await readWeek(now());
  if (week === null) return [];
  const { units } = await content.units(week.lang);
  return week.topics.flatMap(({ unitId }) => {
    const unit = units.find(({ id }) => id === unitId);
    return unit === undefined ? [] : [shortRule(unit, explainIn)];
  });
}

export function createWritten(deps: WrittenDeps): (anchor: TutorAnchor) => Promise<TutorBlock[]> {
  return async (anchor) => {
    const explainIn = await readExplainLang(deps.store);
    switch (anchor.kind) {
      case 'word':
        return wordBlocks(deps, anchor, explainIn);
      case 'sentence':
        return sentenceBlocks(deps, anchor, explainIn);
      case 'rule':
        return ruleBlocks(deps, anchor, explainIn);
      case 'miss':
        return missBlocks(deps, anchor, explainIn);
      case 'week':
        return weekBlocks(deps, explainIn);
      case 'scene':
      case 'free':
        return [];
    }
  };
}
