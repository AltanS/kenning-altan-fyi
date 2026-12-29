/**
 * A Tutor for the tests of the screens. Every answer is set by the test, so each state of TutorAnswer can be drawn.
 * It asks no model and reads no store.
 *
 *   const tutor = createFakeTutor({ ask: fakeProblem('offline') });
 *   tutor.set({ ask: fakeOk('A {ev} is a house. More.') });   // later in the same test
 *
 * `tutor.calls` holds every call, the oldest first. A part that is left out answers as a tutor with a model would.
 */
import type { SentenceNote, TalkLine } from '#app/lib/ai/contracts';
import type { AiProblem } from '#app/lib/ai/model/port';
import type { GuardName, InfoLine, ModelClass } from '#app/lib/ai/tutor/ask-table';
import type {
  CheckTranslationResult,
  ExploreEntryResult,
  ModelMark,
  Suggestion,
  TalkTurn,
  Tutor,
  TutorAnchor,
  TutorAnswer,
  TutorBlock,
  TutorModel,
  TutorTalk,
  WeekLesson,
} from '#app/lib/ai/tutor/contracts';
import { FAKE_MODELS } from './fake-model-port';

export const FAKE_TUTOR_MODEL: TutorModel = {
  ref: FAKE_MODELS.middle.ref,
  provider: 'openrouter',
  place: 'cloud',
  name: 'OpenRouter',
  maker: 'Google',
  label: 'Gemini 3.8 Flash',
  cls: 'middle',
  family: 'gemini-flash',
};

export const FAKE_MARK: ModelMark = {
  model: FAKE_TUTOR_MODEL.ref.model,
  name: FAKE_TUTOR_MODEL.name,
  maker: FAKE_TUTOR_MODEL.maker,
  provider: FAKE_TUTOR_MODEL.provider,
  place: FAKE_TUTOR_MODEL.place,
  family: FAKE_TUTOR_MODEL.family,
  cls: FAKE_TUTOR_MODEL.cls,
  standing: 'untested',
};

export const fakeOk = <Value>(value: Value, mark: ModelMark = FAKE_MARK): TutorAnswer<Value> => ({ state: 'ok', value, mark });
export const fakeRefused = (failure: GuardName = 'wrong-language'): TutorAnswer<never> => ({ state: 'refused', failure });
export const fakeProblem = (problem: AiProblem): TutorAnswer<never> => ({ state: 'problem', problem });
export const fakeNotOffered = (cls: ModelClass = 'small'): TutorAnswer<never> => ({ state: 'not-offered', cls });
export const fakeNoModel = (): TutorAnswer<never> => ({ state: 'no-model' });

export interface FakeTalk {
  opening?: string;
  maxTurns?: number;
  ready?: 'ready' | AiProblem;
  /** The answers to the lines of the learner, in turn. The last one stays. */
  turns?: readonly ({ state: 'ok'; turn: TalkTurn } | { state: 'problem'; problem: AiProblem })[];
  goals?: readonly string[];
  corrections?: TutorAnswer<Suggestion[]>;
}

export interface FakeTutorState {
  /** null: no model is set. The model moves then answer 'no-model', and no talk opens. */
  model: TutorModel | null;
  /** Optional override for capableModel(); falls back to `model` when left out. */
  capableModel?: TutorModel | null;
  written: readonly TutorBlock[];
  ask: TutorAnswer<string>;
  /** Sentences that reach `onSentence`. Left out: those of the value of an 'ok' answer, and none for the others. */
  sentences?: readonly string[];
  secondLook: TutorAnswer<{ couldBeRight: boolean; note: string }>;
  sentenceParts: TutorAnswer<SentenceNote[]>;
  moreExamples: TutorAnswer<SentenceNote[]>;
  secondTranslation: TutorAnswer<{ text: string; isSame: boolean }>;
  checkTranslation: TutorAnswer<CheckTranslationResult>;
  exploreEntry: TutorAnswer<ExploreEntryResult>;
  talk: FakeTalk;
  week: WeekLesson | null;
  courseWish: Awaited<ReturnType<Tutor['courseWish']>>;
  info: InfoLine;
  /** Set: `ask` answers only when it resolves, so a test can look at the waiting screen. */
  wait?: Promise<void>;
}

export interface FakeTutorCall {
  name: keyof Tutor;
  anchor?: TutorAnchor;
  question?: string | null;
  /** The lines that openTalk was given to go on with. */
  lines?: readonly TalkLine[];
}

export interface FakeTutor extends Tutor {
  readonly calls: readonly FakeTutorCall[];
  set(changes: Partial<FakeTutorState>): void;
}

const DEFAULTS: FakeTutorState = {
  model: FAKE_TUTOR_MODEL,
  written: [{ kind: 'written', from: 'rule-card', text: 'A written rule about {ev|e|}.', unitId: 'tr.a1.01' }],
  ask: fakeOk('A first sentence. A second one.'),
  secondLook: fakeOk({ couldBeRight: false, note: 'The case is another one here.' }),
  talk: {},
  sentenceParts: fakeOk<SentenceNote[]>([{ kind: 'part', words: ['Eve'], text: 'home' }]),
  moreExamples: fakeOk<SentenceNote[]>([{ kind: 'example', words: ['ev'], text: 'Ev büyük.' }]),
  secondTranslation: fakeOk({ text: 'I am going home.', isSame: false }),
  checkTranslation: fakeOk<CheckTranslationResult>({
    verdict: 'good',
    best: 'ev',
    alternatives: [],
    note: 'Accurate everyday translation.',
    example: { target: 'Ev büyük.', gloss: 'The house is big.' },
  }),
  exploreEntry: fakeOk<ExploreEntryResult>({
    headword: 'ev',
    summary: 'A house or home in everyday Turkish.',
    related: [{ term: 'ev sahibi', gloss: 'host or landlord', kind: 'compound', note: null }],
    examples: [{ target: 'Eve gidiyorum.', gloss: 'I am going home.' }],
    watchOut: null,
  }),
  week: null,
  courseWish: null,
  info: { standing: 'untested', family: FAKE_TUTOR_MODEL.family, lang: 'tr', samples: null, wrong: null, misfit: null, readBy: null },
};

const sentencesOf = (answer: TutorAnswer<string>): string[] => (answer.state === 'ok' ? answer.value.split(/(?<=[.!?])\s+/u) : []);

function fakeTalk(talk: FakeTalk, goOn: readonly TalkLine[]): TutorTalk {
  const lines: TalkLine[] = [...goOn];
  const turns = talk.turns ?? [{ state: 'ok', turn: { line: 'And then?', aside: null, ended: false } }];
  let asked = 0;
  return {
    mark: FAKE_MARK,
    opening: talk.opening ?? 'Hello.',
    maxTurns: talk.maxTurns ?? 8,
    prepare: async () => talk.ready ?? 'ready',
    async say(text) {
      const reply = turns[Math.min(asked, turns.length - 1)];
      if (reply === undefined) throw new Error('A fake talk needs at least one turn.');
      asked += 1;
      if (reply.state !== 'ok') return reply;
      lines.push({ who: 'learner', text });
      if (reply.turn.line !== null) lines.push({ who: 'partner', text: reply.turn.line });
      return reply;
    },
    lines: () => lines,
    usedGoals: () => new Set(talk.goals),
    corrections: async () => talk.corrections ?? fakeOk<Suggestion[]>([]),
  };
}

export function createFakeTutor(start: Partial<FakeTutorState> = {}): FakeTutor {
  let state: FakeTutorState = { ...DEFAULTS, ...start };
  const calls: FakeTutorCall[] = [];
  const answerOf = <Value>(answer: TutorAnswer<Value>): TutorAnswer<Value> => (state.model === null ? fakeNoModel() : answer);
  const capableOf = (): TutorModel | null => (state.capableModel === undefined ? state.model : state.capableModel);
  const capableAnswerOf = <Value>(answer: TutorAnswer<Value>): TutorAnswer<Value> => (capableOf() === null ? fakeNoModel() : answer);

  return {
    calls,
    set(changes) {
      state = { ...state, ...changes };
    },
    async model() {
      calls.push({ name: 'model' });
      return state.model;
    },
    async capableModel() {
      calls.push({ name: 'capableModel' });
      return capableOf();
    },
    infoOf({ family, lang }) {
      return { ...state.info, family, lang };
    },
    async written(anchor) {
      calls.push({ name: 'written', anchor });
      return [...state.written];
    },
    async ask(anchor, { question, onSentence, signal }) {
      calls.push({ name: 'ask', anchor, question });
      await state.wait;
      if (signal?.aborted === true) return fakeProblem('stopped');
      const answer = answerOf(state.ask);
      for (const sentence of state.sentences ?? sentencesOf(answer)) onSentence?.(sentence);
      return answer;
    },
    async sentenceParts(anchor) {
      calls.push({ name: 'sentenceParts', anchor });
      return answerOf(state.sentenceParts);
    },
    async moreExamples(anchor, { phrase }) {
      calls.push({ name: 'moreExamples', anchor, question: phrase });
      return answerOf(state.moreExamples);
    },
    async secondTranslation({ text }) {
      calls.push({ name: 'secondTranslation', question: text });
      return answerOf(state.secondTranslation);
    },
    async checkTranslation({ source }) {
      calls.push({ name: 'checkTranslation', question: source });
      return capableAnswerOf(state.checkTranslation);
    },
    async exploreEntry({ source }) {
      calls.push({ name: 'exploreEntry', question: source });
      return capableAnswerOf(state.exploreEntry);
    },
    async secondLook(anchor) {
      calls.push({ name: 'secondLook', anchor });
      return answerOf(state.secondLook);
    },
    async openTalk(anchor, goOn) {
      calls.push({ name: 'openTalk', anchor, lines: goOn?.lines });
      return state.model === null ? null : fakeTalk(state.talk, goOn?.lines ?? []);
    },
    async week() {
      calls.push({ name: 'week' });
      return state.week;
    },
    async courseWish(anchor) {
      calls.push({ name: 'courseWish', anchor });
      return state.courseWish;
    },
  };
}
