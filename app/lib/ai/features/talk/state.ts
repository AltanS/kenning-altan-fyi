/**
 * What is settled in a talk. Code reads it from the learner's lines and from what the partner asked, and the model
 * has no say in it. All pure: each step gives a new state.
 */
import type { TalkLine } from '#app/lib/ai/contracts';
import { isMeant } from '#app/lib/ai/features/talk/meant';
import { asksForSomething, hasNegation, isQuestion, sentencesOf, tellingWords } from '#app/lib/ai/features/talk/words';
import type { Lang } from '#app/lib/lang';
import { phraseOccurs } from '#app/lib/tutor/check/phrase';
import type { SceneTalk, TalkAnswer, TalkMatter } from '#app/lib/tutor/types';

/** The parts of a scene that a talk needs. A test item has no written turns. */
export interface TalkCard extends SceneTalk {
  lang: Lang;
  matters: TalkMatter[];
}

export interface TalkState {
  lines: readonly TalkLine[];
  /** By the id of the matter, in the order in which they were settled. */
  settled: ReadonlyMap<string, readonly TalkAnswer[]>;
  /** Grows with each new answer. */
  news: number;
  /** `news` at the time when the partner last asked for this matter. */
  asked: ReadonlyMap<string, number>;
}

export const EMPTY_STATE: TalkState = { lines: [], settled: new Map(), news: 0, asked: new Map() };

interface Said {
  matter: TalkMatter;
  text: string;
  lang: Lang;
}

/** "Ich möchte nicht mit Karte bezahlen" settles nothing, unless the author wrote the phrase with its "nicht". */
function answersIn({ matter, text, lang }: Said): TalkAnswer[] {
  const given = matter.answers.filter((answer) => answer.phrases.some((phrase) => isMeant({ phrase, text, lang })));
  // "Bar oder mit Karte?" from the learner names both and chooses none.
  return matter.many || given.length === 1 ? given : [];
}

/** Sentence by sentence. The whole line counts only for a phrase that runs over a full stop: "Ja. Ich nehme eins." */
function answersOf(said: Said): TalkAnswer[] {
  // "Was kostet ein Tee?" orders no tea. "Kann ich einen Tee haben?" does.
  const sentences = sentencesOf(said.text, said.lang).filter((text) => !asksForSomething(text, said.lang));
  const bySentence = sentences.flatMap((text) => answersIn({ ...said, text }));
  const all = bySentence.length > 0 ? bySentence : answersIn({ ...said, text: sentences.join(' ') });
  // Who corrects himself means the last one.
  return said.matter.many ? all : all.slice(-1);
}

/**
 * The one answer that a line names in other words than the author's: "Der Bus ist besser" for "Ich nehme den Bus". It
 * needs a word that no other answer of the matter has, so a matter with a single answer gives none.
 */
export function namedAnswer({ matter, text, lang }: Said): TalkAnswer | null {
  if (matter.many || matter.answers.length < 2) return null;
  const told = sentencesOf(text, lang).filter(
    (sentence) => !isQuestion(sentence, lang) && !hasNegation(sentence, lang),
  );
  const said = tellingWords(told.join(' '), lang);
  const words = matter.answers.map((answer) => tellingWords(answer.phrases.join(' '), lang));
  const named = matter.answers.filter((_answer, index) =>
    [...words[index]].some((word) => said.has(word) && !words.some((other, at) => at !== index && other.has(word))),
  );
  return named.length === 1 ? named[0] : null;
}

/** Only right after the question for it, because "Ins Kino? Gern!" names no meeting place. */
function answerToQuestion(card: TalkCard, state: TalkState, said: Said): TalkAnswer[] {
  const last = state.lines[state.lines.length - 1];
  if (last?.who !== 'partner') return [];
  const asked = sentencesOf(last.text, card.lang).flatMap((sentence) => askedIn(card, sentence));
  if (!asked.some((matter) => matter.id === said.matter.id)) return [];
  const named = namedAnswer(said);
  return named === null ? [] : [named];
}

/** What a line of the learner did. */
export interface Heard {
  state: TalkState;
  /** What the line settled. */
  fresh: TalkAnswer[];
}

/** The state after a line of the learner. */
export function hear(card: TalkCard, state: TalkState, text: string): Heard {
  const settled = new Map(state.settled);
  const fresh: TalkAnswer[] = [];
  for (const matter of card.matters) {
    const known = settled.get(matter.id) ?? [];
    const said = { matter, text, lang: card.lang };
    const written = answersOf(said);
    const given = written.length > 0 ? written : answerToQuestion(card, state, said);
    const found = new Map(given.map((answer) => [answer.id, answer]));
    for (const answer of known) found.delete(answer.id);
    if (found.size === 0) continue;
    settled.set(matter.id, matter.many ? [...known, ...found.values()] : [...found.values()]);
    fresh.push(...found.values());
  }
  const lines = [...state.lines, { who: 'learner' as const, text }];
  return { state: { ...state, lines, settled, news: state.news + fresh.length }, fresh };
}

/** A matter without answers is the "Anything else?" of the scene. The model finds more ways to say it than an author. */
const ANYTHING_ELSE = {
  de: ['noch etwas', 'sonst noch *', 'noch einen wunsch'],
  en: ['anything else', 'something else'],
  es: ['algo más', 'alguna otra cosa'],
  tr: ['başka bir şey*', 'başka bir arzu*', 'başka bir isteğ*'],
} satisfies Record<Lang, string[]>;

/** The matters that a sentence of the partner asks for or offers. */
export function askedIn(card: TalkCard, sentence: string): TalkMatter[] {
  const { lang } = card;
  return card.matters.filter(({ asks, answers }) =>
    [...asks, ...(answers.length === 0 ? ANYTHING_ELSE[lang] : [])].some((phrase) =>
      phraseOccurs({ phrase, text: sentence, lang }),
    ),
  );
}

/** The state after a line of the partner. */
export function speak(card: TalkCard, state: TalkState, text: string): TalkState {
  const asked = new Map(state.asked);
  for (const sentence of sentencesOf(text, card.lang)) {
    for (const matter of askedIn(card, sentence)) asked.set(matter.id, state.news);
  }
  return { ...state, asked, lines: [...state.lines, { who: 'partner', text }] };
}

/**
 * Whether the partner may ask for this matter now. Not when it is settled, not before its time, and not twice.
 * Only "Noch einen Wunsch?" may come back, after another order.
 */
export function mayAsk(state: TalkState, matter: TalkMatter): boolean {
  if (!matter.many && state.settled.has(matter.id)) return false;
  if ((matter.after ?? []).some((id) => !state.settled.has(id))) return false;
  const askedAt = state.asked.get(matter.id);
  return askedAt === undefined || (matter.answers.length === 0 && askedAt !== state.news);
}

export function settledAnswers(state: TalkState): TalkAnswer[] {
  return [...state.settled.values()].flat();
}

/** What the learner has to pay: `total` when exactly its answers are settled, else each price, else null. */
export function sumLine(card: TalkCard, state: TalkState): string | null {
  const answers = settledAnswers(state).filter((answer) => answer.price !== undefined);
  const ids = new Set(answers.map((answer) => answer.id));
  const wanted = card.totalOf ?? [];
  const isWhole = wanted.length > 0 && wanted.length === ids.size && wanted.every((id) => ids.has(id));
  if (isWhole && card.total !== undefined) return card.total;
  const prices = [...new Set(answers.flatMap((answer) => answer.price ?? []))];
  return prices.length === 0 ? null : prices.join(' ');
}

export function partnerLines(state: TalkState): string[] {
  return state.lines.filter((line) => line.who === 'partner').map((line) => line.text);
}

export function learnerLines(state: TalkState): string[] {
  return state.lines.filter((line) => line.who === 'learner').map((line) => line.text);
}
