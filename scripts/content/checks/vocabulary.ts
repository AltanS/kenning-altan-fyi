/**
 * Every word the course shows is known for its unit (SPEC 5): the word list up to the unit's band,
 * the function words, the unit's and earlier units' new concepts, and the names, in any of their forms.
 * Of the accepted answers only the first counts: the others are what a learner may bring from elsewhere.
 */
import { LANGS, plain, type Lang } from '#app/lib/lang';
import type { ExerciseItem, Scene, Unit } from '#app/lib/tutor/types';
import { rightSentences, wordsOf } from '../items';
import { lemmasOf, unlisted, withoutKnownLemma, type LemmaTools } from '../known';
import type { Corpus, Loaded } from '../load';
import { collector, type Finding, type Say } from '../report';
import { formsOf, wordSet } from '../words';

/** A text of a course that must hold only known words. */
export interface Shown {
  say: Say;
  id: string;
  /** Before the list of unknown words. */
  message: string;
  lang: Lang;
  known: ReadonlySet<string>;
  words: string[];
}

function bandFor(order: number): number {
  return order <= 4 ? 1 : order <= 8 ? 2 : 3;
}

function knownFor(corpus: Corpus, unit: Unit): Set<string> {
  const earlier = corpus.units.map((loaded) => loaded.value).filter((other) => other.lang === unit.lang && other.order <= unit.order);
  const taught = new Set(earlier.flatMap((other) => other.vocab));
  const concepts = corpus.concepts.flatMap((list) => list.value).filter((concept) => concept.band <= bandFor(unit.order) || taught.has(concept.id));
  const texts = [...concepts.flatMap((concept) => formsOf(concept, unit.lang)), ...(corpus.functionWords[unit.lang] ?? []), ...corpus.names];
  return wordSet(texts, unit.lang);
}

/** What an item shows: its sentence, chips and cue, and the model answer. A form item's answer is proved by 'forms'. */
function itemTexts(item: ExerciseItem, lang: Lang): string[] {
  if (item.type === 'form') return [];
  const [model = ''] = rightSentences(item, lang);
  if (item.type === 'translate') return [model];
  if (item.type === 'order') return [model, ...item.tokens];
  return [model, item.sentence, item.cue ?? ''];
}

function shownByUnit(corpus: Corpus, { file, value: unit }: Loaded<Unit>, into: Finding[]): Shown[] {
  const say = collector('vocabulary', file, into);
  const known = knownFor(corpus, unit);
  const shown = (id: string, texts: readonly string[]): Shown => ({ say, id, message: 'not known for this unit', lang: unit.lang, known, words: texts.flatMap(wordsOf) });
  const examples = [...unit.rule.examples, ...(unit.rule.mix ?? [])].map((example) => plain(example.target));
  return [...unit.items.map((item) => shown(item.id, itemTexts(item, unit.lang))), shown('rule', examples)];
}

/** What of a scene is said in the course language. `talk.role` is an order to the model and is never said. */
function sceneTexts({ turns, talk, lang }: Scene): [string, string][] {
  const spoken = turns.flatMap((turn): [string, string][] => [
    [`turn ${turn.id} partner`, turn.partner],
    ...itemTexts(turn.task, lang).map((text): [string, string] => [turn.task.id, text]),
  ]);
  if (talk === undefined) return spoken;
  const card = [
    ['total', talk.total ?? ''], ['unknown', talk.unknown], ['opening', talk.opening], ['close', talk.close],
    ...talk.facts.map((fact) => ['facts', fact]), ...(talk.knows ?? []).map((fact) => ['knows', fact]), ...talk.lines.map((line) => ['lines', line]),
    ...(talk.matters ?? []).flatMap((matter) => matter.answers).flatMap((answer) => [[`answer ${answer.id} say`, answer.say ?? ''], [`answer ${answer.id} price`, answer.price ?? '']]),
  ];
  return [...spoken, ...card.map(([field = '', text = '']): [string, string] => [`talk.${field}`, text])];
}

/** A scene may use what the unit it follows may use, and the partner's name. */
function shownByScene(corpus: Corpus, { file, value: scene }: Loaded<Scene>, into: Finding[]): Shown[] {
  const say = collector('vocabulary', file, into);
  const unit = corpus.units.map((loaded) => loaded.value).find((candidate) => candidate.id === scene.after);
  if (unit === undefined) {
    say(scene.id, `the unit ${scene.after} that it follows is not here, so its words cannot be checked`);
    return [];
  }
  const known = new Set([...knownFor(corpus, unit), ...wordSet([scene.partner.name], scene.lang)]);
  const byPlace = new Map<string, string[]>();
  for (const [where, text] of sceneTexts(scene)) byPlace.set(where, [...(byPlace.get(where) ?? []), ...wordsOf(text)]);
  return [...byPlace].map(([id, words]) => ({ say, id, message: `not known after ${scene.after}`, lang: scene.lang, known, words }));
}

export function shownByCourse(corpus: Corpus, into: Finding[]): Shown[] {
  return [
    ...corpus.units.filter((loaded) => loaded.isTarget).flatMap((unit) => shownByUnit(corpus, unit, into)),
    ...corpus.scenes.filter((loaded) => loaded.isTarget).flatMap((scene) => shownByScene(corpus, scene, into)),
  ];
}

/** Reports the unknown words. The tools are asked once per language, and only about words that are not listed. */
export function reportUnknown(corpus: Corpus, shown: readonly Shown[], tools: LemmaTools): void {
  const names = new Map(LANGS.map((lang) => [lang, wordSet(corpus.names, lang)]));
  const open = shown.map((text) => ({
    text,
    words: unlisted({ lang: text.lang, words: text.words, known: text.known, names: names.get(text.lang) ?? new Set() }),
  }));
  const lemmas = new Map(
    [...new Set(open.map(({ text }) => text.lang))].map((lang) => [
      lang,
      lemmasOf(tools, lang, open.filter(({ text }) => text.lang === lang).flatMap(({ words }) => words)),
    ]),
  );
  for (const { text, words } of open) {
    const unknown = withoutKnownLemma(text.lang, words, text.known, lemmas.get(text.lang) ?? new Map());
    if (unknown.length > 0) text.say(text.id, `${text.message}: ${[...new Set(unknown)].join(', ')}`);
  }
}
