/** The written voice: the word list, the rule cards, the texts of the error tags. It needs no model and no network. */
import { missFacts, wordOfAnchor, wordParts, type AnchorOf } from '#app/lib/ai/tutor/anchor-facts';
import { readExplainLang, type TutorReading } from '#app/lib/ai/tutor/content';
import type { ReadWeek, TutorAnchor, TutorBlock } from '#app/lib/ai/tutor/contracts';
import { plain, type ExplainLang } from '#app/lib/lang';
import { rulesInLine } from '#app/lib/page/rules-in-line';
import type { Unit } from '#app/lib/tutor/types';

export interface WrittenDeps extends TutorReading {
  readWeek: ReadWeek;
  now: () => number;
}

type Source = Extract<TutorBlock, { kind: 'written' }>['from'];

const block = (from: Source, text: string): TutorBlock => ({ kind: 'written', from, text });
const shortRule = (unit: Unit, explainIn: ExplainLang): TutorBlock => block('rule-card', unit.title[explainIn] + ': ' + unit.rule.short[explainIn]);

async function wordBlocks(deps: WrittenDeps, anchor: AnchorOf<'word'>, explainIn: ExplainLang): Promise<TutorBlock[]> {
  const { concept, row } = await wordOfAnchor(deps, anchor);
  if (concept === null) return row === null || row.gloss === '' ? [] : [block('word-list', row.lemma + ' = ' + row.gloss)];
  const { head, forms } = wordParts(concept, anchor.lang);
  const meaningLang = row?.glossLang ?? explainIn;
  return [
    block('word-list', head + ' = ' + concept.words[meaningLang].lemma),
    ...(forms.length === 0 ? [] : [block('word-list', Object.values(concept.words[anchor.lang].forms).map(plain).join(', '))]),
    block('sentence-bank', concept.example[anchor.lang] + ' = ' + concept.example[meaningLang]),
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
  return [
    block('rule-card', short[explainIn]),
    block('rule-card', body[explainIn]),
    ...examples.map(({ target, gloss }) => block('rule-card', plain(target) + (gloss[explainIn] === undefined ? '' : ' = ' + gloss[explainIn]))),
  ];
}

async function missBlocks(deps: WrittenDeps, anchor: AnchorOf<'miss'>, explainIn: ExplainLang): Promise<TutorBlock[]> {
  const { unit, tag, item } = await missFacts(deps, anchor);
  const said = [
    ...(tag === null ? [] : [block('error-tag', tag.say[explainIn])]),
    ...(item?.why === undefined ? [] : [block('item-why', item.why[explainIn])]),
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
