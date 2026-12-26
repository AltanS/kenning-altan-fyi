/**
 * The rules of SPEC.md for units and scenes: structure beyond the schema ('schema'), and the proof that the
 * engine's own checker reads every key and every named wrong answer as the author meant it ('keys').
 */
import { GAP_MARK, type ErrorTag, type ExerciseItem, type Scene, type Unit } from '#app/lib/tutor/types';
import { LANGS, EXPLAIN_LANGS, type Lang } from '#app/lib/lang';
import { checkItem, expand, normalise } from '../engine';
import { keysOf, rightSentences, wordsOf } from '../items';
import { collector, type Finding, type Say } from '../report';

/** A unit needs 24 items, and no bigger pattern set is named in SPEC 2. */
const MIN_ITEMS = 24;
const MAX_WORDS = 10;

export interface UnitContext {
  file: string;
  tags: readonly ErrorTag[];
  /** Forms that stop a slip from passing for another real word. */
  knownForms: ReadonlySet<string>;
}

function unitNumber(id: string): number {
  return Number(id.split('.')[2]);
}

export function courseForms(units: readonly Unit[], lang: Lang): Set<string> {
  const texts = units
    .filter((unit) => unit.lang === lang)
    .flatMap((unit) => unit.items)
    .flatMap((item) => rightSentences(item, lang).concat(keysOf(item, lang)));
  return new Set(texts.flatMap((text) => normalise(text, lang).split(' ')));
}

export function checkUnit(unit: Unit, context: UnitContext, into: Finding[]): void {
  const rules = collector('schema', context.file, into);
  const keys = collector('keys', context.file, into);
  checkUnitStructure(unit, context.tags, rules);
  checkRuleText(unit, rules);
  const glossLangs = LANGS.filter((lang) => lang !== unit.lang);
  const seenSentences = new Set<string>();
  for (const item of unit.items) {
    checkItemStructure(item, unit.lang, glossLangs, rules);
    checkItemKeys(item, unit.lang, context.knownForms, keys);
    if (item.type !== 'gap' && item.type !== 'choose') continue;
    const [first = ''] = rightSentences(item, unit.lang);
    const full = normalise(first, unit.lang);
    if (seenSentences.has(full)) rules(item.id, 'same full sentence as another item');
    seenSentences.add(full);
  }
}

function checkUnitStructure(unit: Unit, registry: readonly ErrorTag[], say: Say): void {
  // The ids say "a1" for all twelve units, also the last ones, which are A2.
  const wanted = `${unit.lang}.a1.${String(unit.order).padStart(2, '0')}`;
  if (unit.id !== wanted) say(unit.id, `id does not match language and order, expected ${wanted}`);
  if (unit.items.length < MIN_ITEMS) say(unit.id, `fewer than ${MIN_ITEMS} items: ${unit.items.length}`);
  if (new Set(unit.items.map((item) => item.id)).size !== unit.items.length) say(unit.id, 'item id twice');
  for (const required of unit.requires) {
    if (!(unitNumber(required) < unit.order)) say(unit.id, `requires ${required}, which is not an earlier unit`);
  }
  checkTags(unit, registry, say);
}

function checkTags(unit: Unit, registry: readonly ErrorTag[], say: Say): void {
  const known = new Map(registry.map((tag) => [tag.id, tag]));
  const used = new Set(unit.items.flatMap((item) => item.wrong.map((entry) => entry.tag)));
  for (const tag of new Set([...used, ...unit.tags])) {
    if (!unit.tags.includes(tag) || !used.has(tag)) say(tag, 'tag list and items disagree');
    const home = known.get(tag)?.unit;
    if (home === undefined) say(tag, 'tag is not in tags.json');
    else if (unitNumber(home) > unit.order) say(tag, `tag home ${home} is after this unit`);
  }
}

function checkRuleText(unit: Unit, say: Say): void {
  for (const lang of EXPLAIN_LANGS) {
    const count = wordsOf(unit.rule.body[lang]).length;
    if (count < 60 || count > 140) say('rule.body', `${lang} has ${count} words, 60 to 140 are allowed`);
    if (unit.rule.short[lang].length > 110) say('rule.short', `${lang} has ${unit.rule.short[lang].length} characters, 110 are allowed`);
    for (const source of LANGS) {
      if (source === unit.lang) continue;
      if (unit.rule.contrast[source]?.[lang] === undefined) say('rule.contrast', `no note for speakers of ${source} in ${lang}`);
    }
  }
}

function checkItemStructure(item: ExerciseItem, lang: Lang, glossLangs: readonly Lang[], say: Say): void {
  for (const glossLang of glossLangs) {
    if (item.gloss[glossLang] === undefined) say(item.id, `no gloss in ${glossLang}`);
  }
  if (item.gloss[lang] !== undefined) say(item.id, 'gloss in the target language');
  if (item.type === 'choose' && (item.wrong.length < 2 || item.wrong.length > 3)) say(item.id, 'needs two or three wrong options');
  if (item.type !== 'gap' && item.type !== 'choose') return;
  if (item.sentence.split(GAP_MARK).length !== 2) say(item.id, 'not exactly one gap');
  const [full = ''] = rightSentences(item, lang);
  if (wordsOf(full).length > MAX_WORDS) say(item.id, `longer than ${MAX_WORDS} words`);
}

function checkItemKeys(item: ExerciseItem, lang: Lang, knownForms: ReadonlySet<string>, say: Say): void {
  const keys = keysOf(item, lang);
  if (new Set(keys.map((key) => normalise(key, lang))).size !== keys.length) say(item.id, 'the same key twice');
  if (item.type === 'order') checkChips(item.tokens, [...keys, ...item.wrong.flatMap((entry) => expand(entry.answer, lang))], lang, item.id, say);
  const context = { lang, knownForms, nudged: true };
  for (const key of keys) {
    const result = checkItem(item, key, context);
    if (result.kind !== 'verdict' || result.verdict.kind !== 'correct' || result.verdict.slip !== null) say(item.id, `own key refused: ${key}`);
  }
  for (const entry of item.wrong) {
    for (const answer of expand(entry.answer, lang)) {
      const result = checkItem(item, answer, context);
      if (result.kind !== 'verdict' || result.verdict.kind !== 'miss' || result.verdict.errorTag !== entry.tag) {
        say(item.id, `wrong answer "${answer}" does not give ${entry.tag}`);
      }
    }
  }
}

function checkChips(tokens: readonly string[], answers: readonly string[], lang: Lang, id: string, say: Say): void {
  const sort = (text: string): string => normalise(text, lang).split(' ').toSorted().join(' ');
  const chips = sort(tokens.join(' '));
  for (const answer of answers) {
    if (sort(answer) !== chips) say(id, `the chips do not make: ${answer}`);
  }
}

/** A scene's tasks follow the item rules. Its tags need a home up to the unit the scene comes after. */
export function checkScene(scene: Scene, context: UnitContext, into: Finding[]): void {
  const rules = collector('schema', context.file, into);
  const keys = collector('keys', context.file, into);
  const glossLangs = LANGS.filter((lang) => lang !== scene.lang);
  const goals = new Set(scene.goals.map((goal) => goal.id));
  const homes = new Map(context.tags.map((tag) => [tag.id, tag.unit]));
  for (const turn of scene.turns) {
    if (turn.goal !== undefined && !goals.has(turn.goal)) rules(turn.id, `unknown goal ${turn.goal}`);
    for (const glossLang of glossLangs) {
      if (turn.gloss[glossLang] === undefined) rules(turn.id, `no gloss in ${glossLang}`);
    }
    for (const entry of turn.task.wrong) {
      const home = homes.get(entry.tag);
      if (home === undefined || unitNumber(home) > unitNumber(scene.after)) rules(turn.task.id, `tag without a home up to ${scene.after}: ${entry.tag}`);
    }
    checkItemStructure(turn.task, scene.lang, glossLangs, rules);
    checkItemKeys(turn.task, scene.lang, context.knownForms, keys);
  }
}
