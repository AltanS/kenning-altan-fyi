/**
 * The plain way: the model gets the whole card and the whole talk, and leads it. Only the guards of its row stay, and
 * no line is cut to the facts. For the scenes of a model that keeps a long instruction, and for every free talk.
 */
import type { TalkLine } from '#app/lib/ai/contracts';
import { intercept, type Intercept } from '#app/lib/ai/features/talk/intercept';
import { messagesOf } from '#app/lib/ai/features/talk/prompt';
import { sentencesOf, withoutCutEnd } from '#app/lib/ai/features/talk/words';
import type { AskStyle, GuardName, TutorMove } from '#app/lib/ai/tutor/ask-table';
import type { LearnerCard } from '#app/lib/ai/tutor/contracts';
import { firstFailure, MAX_WORDS, oneLine } from '#app/lib/ai/tutor/guards';
import type { Lang } from '#app/lib/lang';
import { sumsOf } from './amounts';
import { FREE_LINES, freeSystem, lastTurnNote } from './free-prompt';
import { answeredLines, triesOf, type AskLine, type LineAnswer, type LineStyle, type Partner } from './partner';
import { factsNote, sceneSystem } from './plain-prompt';
import { goalsUsed, type TalkScene } from './scene';

type PlainStyle = LineStyle & Pick<AskStyle, 'guards' | 'factsAgain' | 'instructions'>;

/** What differs between a scene and a free talk. */
interface PlainTalk {
  move: Extract<TutorMove, 'talk-scene' | 'talk-free'>;
  lang: Lang;
  system: string;
  /** Written by us or by the author of the scene. */
  opening: string;
  /** The model begins the talk itself, and the written opening stands in for a line that fell. */
  isOpeningAsked: boolean;
  maxTurns: number;
  /** Behind every line of the learner. */
  notes: readonly string[];
  /** Lines that never reach the model. */
  asides: readonly Extract<Intercept, 'language-question' | 'off-scene'>[];
  /** Everything with a number that the partner may say. */
  known: readonly string[];
  /** Stands in for a line that no try got right. */
  standIn: (at: { turn: number; isEnd: boolean }) => string;
  usedGoals: (lines: readonly TalkLine[]) => ReadonlySet<string>;
}

export interface PlainInput {
  ask: AskLine;
  style: PlainStyle;
  /** The lines of a talk that goes on. Empty for a new one. */
  lines: readonly TalkLine[];
}

/** Two sentences of a line that stayed too long at the last try. */
const shortened = (text: string, lang: Lang): string => sentencesOf(text, lang).slice(0, 2).join(' ');

interface LineToCheck extends Pick<PlainTalk, 'move' | 'lang' | 'known'> {
  guards: AskStyle['guards'];
  text: string;
  heard: readonly TalkLine[];
}

/** null: the line may be shown. The bench leaves out what falls here, because no learner would see it. */
export function plainFailure({ move, lang, known: written, guards, text, heard }: LineToCheck): GuardName | null {
  const said = heard.filter(({ who }) => who === 'partner').map((line) => line.text);
  const told = [...written, ...heard.filter(({ who }) => who === 'learner').map((line) => line.text)];
  const known = guards.includes('new-number') ? [...told, sumsOf(told)] : told;
  return firstFailure(guards, { text, lang, isProse: false, maxWords: MAX_WORDS[move], known, said });
}

function createPlainPartner({ ask, style, lines: before }: PlainInput, talk: PlainTalk): Partner {
  const { lang, system, move } = talk;
  const { maxTokens, historyTurns, guards } = style;
  const answered = answeredLines(before);
  let lines: readonly TalkLine[] = answered.length > 0 ? answered : [{ who: 'partner', text: talk.opening }];
  let isOpeningOpen = talk.isOpeningAsked && answered.length === 0;

  const failureOf = (text: string, heard: readonly TalkLine[]) => plainFailure({ move, lang, known: talk.known, guards, text, heard });

  /** null: no try gave a line that may be shown. */
  const modelLine = async (opts: { heard: readonly TalkLine[]; notes: readonly string[]; signal?: AbortSignal }): Promise<LineAnswer | null> => {
    const { heard, notes, signal } = opts;
    const messages = messagesOf({ lang, lines: heard, notes, historyTurns });
    let last = '';
    for (const temperature of triesOf(style)) {
      const answer = await ask({ system, messages, maxTokens, temperature, signal });
      if (!answer.ok) return answer;
      last = oneLine(answer.finish === 'length' ? withoutCutEnd(answer.text, lang) : answer.text);
      if (failureOf(last, heard) === null) return { ...answer, text: last };
    }
    const short = shortened(last, lang);
    return failureOf(short, heard) === null ? { ok: true, text: short, finish: 'stop' } : null;
  };

  return {
    get opening() {
      return lines[0]?.text ?? talk.opening;
    },
    maxTurns: talk.maxTurns,
    lines: () => lines,
    usedGoals: () => talk.usedGoals(lines),
    async warmUp(signal) {
      if (!isOpeningOpen) {
        const messages = messagesOf({ lang, lines: [...lines, { who: 'learner', text: '.' }], notes: [], historyTurns });
        const answer = await ask({ system, messages, maxTokens: 1, temperature: style.temperature, signal });
        return answer.ok ? 'ready' : answer.problem;
      }
      const answer = await modelLine({ heard: [], notes: [], signal });
      if (answer !== null && !answer.ok) return answer.problem;
      // A learner who did not wait has answered the written opening, so that one stays.
      if (isOpeningOpen && answer !== null) lines = [{ who: 'partner', text: answer.text }];
      isOpeningOpen = false;
      return 'ready';
    },
    async say(text, signal) {
      const learner = text.trim();
      const intercepted = intercept({ text: learner, lang, isFirst: lines.length === 1 });
      const aside = talk.asides.find((kind) => kind === intercepted);
      if (aside !== undefined) return { state: 'ok', turn: { line: null, aside, ended: false } };
      isOpeningOpen = false;
      const heard: readonly TalkLine[] = [...lines, { who: 'learner', text: learner }];
      const turn = heard.filter(({ who }) => who === 'learner').length;
      const isLast = turn >= talk.maxTurns;
      const notes = isLast ? [...talk.notes, lastTurnNote(lang, style.instructions)] : talk.notes;
      const answer = await modelLine({ heard, notes, signal });
      if (answer !== null && !answer.ok) return { state: 'problem', problem: answer.problem };
      const ended = isLast || intercepted === 'goodbye';
      const line = answer?.text ?? talk.standIn({ turn, isEnd: ended });
      lines = [...heard, { who: 'partner', text: line }];
      return { state: 'ok', turn: { line, aside: null, ended } };
    },
  };
}

/** Everything with a number that the partner of a scene may say. */
export function knownInScene({ facts, knows = [], lines, total, unknown, opening, close }: NonNullable<TalkScene['talk']>): string[] {
  return [...facts, ...knows, ...lines, ...(total === undefined ? [] : [total]), unknown, opening, close];
}

/** null: a scene without a card for the model keeps its written dialogue. */
export function createPlainScene(input: PlainInput & { scene: TalkScene; level: LearnerCard['level'] }): Partner | null {
  const { scene, level, style } = input;
  const { talk, lang } = scene;
  if (talk === undefined) return null;
  const { unknown, opening, close } = talk;
  return createPlainPartner(input, {
    move: 'talk-scene',
    lang,
    system: sceneSystem({ lang, level, address: scene.partner.address, talk, factsAgain: style.factsAgain }),
    opening,
    isOpeningAsked: false,
    maxTurns: talk.maxTurns,
    notes: style.factsAgain ? [factsNote(talk)] : [],
    asides: [],
    known: knownInScene(talk),
    standIn: ({ isEnd }) => (isEnd ? close : unknown),
    usedGoals: (said) => goalsUsed(scene, said),
  });
}

export const FREE_TURNS = 12;

export interface FreeInput extends PlainInput {
  lang: Lang;
  level: LearnerCard['level'];
  topic: string | null;
  /** The lines of the learner card that fit. */
  facts: readonly string[];
}

export function createFreePartner(input: FreeInput): Partner {
  const { lang, level, topic, facts, style } = input;
  const { opening, goOn, close } = FREE_LINES[lang];
  return createPlainPartner(input, {
    move: 'talk-free',
    lang,
    system: freeSystem({ lang, level, topic, facts, instructions: style.instructions }),
    opening,
    isOpeningAsked: true,
    maxTurns: FREE_TURNS,
    notes: [],
    // A small model corrects badly, and its instructions in the target language do not hold it back.
    asides: style.instructions === 'target' ? ['language-question', 'off-scene'] : [],
    known: [topic ?? '', ...facts],
    standIn: ({ turn, isEnd }) => (isEnd ? close : (goOn[turn % goOn.length] ?? close)),
    usedGoals: () => new Set(),
  });
}
