/**
 * Every word of a right sentence is known for its unit (SPEC 5): the word list up to the unit's band,
 * the function words, the unit's and earlier units' new concepts, and the names.
 */
import type { Scene, Unit } from '#app/lib/tutor/types';
import { normalise } from '../engine';
import { rightSentences, wordsOf } from '../items';
import type { Corpus, Loaded } from '../load';
import { collector, type Finding } from '../report';
import { formsOf, wordSet } from '../words';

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

function checkOne(corpus: Corpus, { file, value: unit }: Loaded<Unit>, into: Finding[]): void {
  const say = collector('vocabulary', file, into);
  const known = knownFor(corpus, unit);
  for (const item of unit.items) {
    const sentences = item.type === 'form' ? [] : rightSentences(item, unit.lang);
    const unknown = new Set(sentences.flatMap(wordsOf).filter((word) => !known.has(normalise(word, unit.lang))));
    if (unknown.size > 0) say(item.id, `not known for this unit: ${[...unknown].join(', ')}`);
  }
}

/** What of a scene is said in the course language. `talk.role` is an order to the model and is never said. */
function sceneTexts({ turns, talk, lang }: Scene): [string, string][] {
  const spoken = turns.flatMap((turn): [string, string][] => [
    [`turn ${turn.id} partner`, turn.partner],
    ...(turn.task.type === 'form' ? [] : rightSentences(turn.task, lang).map((text): [string, string] => [turn.task.id, text])),
  ]);
  if (talk === undefined) return spoken;
  const card = [
    ['total', talk.total ?? ''], ['unknown', talk.unknown], ['opening', talk.opening], ['close', talk.close],
    ...talk.facts.map((fact) => ['facts', fact]), ...talk.lines.map((line) => ['lines', line]),
    ...(talk.matters ?? []).flatMap((matter) => matter.answers).flatMap((answer) => [[`answer ${answer.id} say`, answer.say ?? ''], [`answer ${answer.id} price`, answer.price ?? '']]),
  ];
  return [...spoken, ...card.map(([field = '', text = '']): [string, string] => [`talk.${field}`, text])];
}

/** A scene may use what the unit it follows may use, and the partner's name. */
function checkScene(corpus: Corpus, { file, value: scene }: Loaded<Scene>, into: Finding[]): void {
  const say = collector('vocabulary', file, into);
  const unit = corpus.units.map((loaded) => loaded.value).find((candidate) => candidate.id === scene.after);
  if (unit === undefined) {
    say(scene.id, `the unit ${scene.after} that it follows is not here, so its words cannot be checked`);
    return;
  }
  const known = new Set([...knownFor(corpus, unit), ...wordSet([scene.partner.name], scene.lang)]);
  const unknown = new Map<string, Set<string>>();
  for (const [where, text] of sceneTexts(scene)) {
    const words = wordsOf(text).filter((word) => !known.has(normalise(word, scene.lang)));
    if (words.length > 0) unknown.set(where, new Set([...(unknown.get(where) ?? []), ...words]));
  }
  for (const [where, words] of unknown) say(where, `not known after ${scene.after}: ${[...words].join(', ')}`);
}

export function checkVocabulary(corpus: Corpus, into: Finding[]): void {
  for (const unit of corpus.units.filter((loaded) => loaded.isTarget)) checkOne(corpus, unit, into);
  for (const scene of corpus.scenes.filter((loaded) => loaded.isTarget)) checkScene(corpus, scene, into);
}
