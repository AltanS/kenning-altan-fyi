/** A tutor for the tests of the screens: it says what a test hands in, and writes down what it was asked. */
import type { TutorServices } from '#app/components/model/tutor-services';
import { infoLine } from '#app/lib/ai/tutor/ask-table';
import type {
  AskOptions,
  ModelMark,
  Tutor,
  TutorAnswer,
  TutorBlock,
  TutorModel,
  TutorNoteBody,
} from '#app/lib/ai/tutor/contracts';

export const SONNET: TutorModel = {
  ref: { connectionId: 'c1', model: 'claude-sonnet-5-6' },
  provider: 'anthropic',
  place: 'cloud',
  name: 'Anthropic',
  maker: null,
  label: 'Claude Sonnet 5.6',
  cls: 'capable',
  family: 'claude',
};

export const GEMMA: TutorModel = {
  ref: { connectionId: 'device', model: 'gemma-4-E4B' },
  provider: 'device',
  place: 'device',
  name: null,
  maker: null,
  label: 'Gemma 4 E4B',
  cls: 'small',
  family: 'gemma-4-e4b',
};

export function markOf({ label, name, maker, provider, place, family, cls }: TutorModel): ModelMark {
  return { model: label, name, maker, provider, place, family, cls, standing: 'untested' };
}

export const okAnswer = (value: string, model = SONNET): TutorAnswer<string> => ({
  state: 'ok',
  value,
  mark: markOf(model),
});

/** What a test changes while the screen is open. */
interface Now {
  model: TutorModel | null;
  arrival: ReturnType<TutorServices['arrival']['read']>;
  isStoreBroken: boolean;
}

export interface SmallTutorOptions {
  model?: TutorModel | null;
  written?: TutorBlock[];
  /** The answer to each question in turn. The last one is said again. */
  answers?: ((options: AskOptions) => Promise<TutorAnswer<string>>)[];
}

const nobodyAsks = (): Promise<never> => Promise.reject(new Error('This test does not ask for it.'));

export function smallTutor({ model = SONNET, written = [], answers = [] }: SmallTutorOptions = {}) {
  const asked: (string | null)[] = [];
  /** What the model was told of the questions before, for each question. */
  const told: AskOptions['before'][] = [];
  const kept: TutorNoteBody[] = [];
  const now: Now = { model, arrival: null, isStoreBroken: false };
  const tutor: Tutor = {
    model: () => Promise.resolve(now.model),
    capableModel: () => Promise.resolve(now.model),
    infoOf: ({ family, move, lang }) => infoLine({ results: [], family, move, lang, askHash: '' }),
    written: () => Promise.resolve(written),
    ask: (_anchor, options) => {
      const answer = answers[Math.min(asked.length, answers.length - 1)];
      asked.push(options.question);
      told.push(options.before);
      return answer === undefined ? nobodyAsks() : answer(options);
    },
    sentenceParts: nobodyAsks,
    moreExamples: nobodyAsks,
    secondTranslation: nobodyAsks,
    checkTranslation: nobodyAsks,
    exploreEntry: nobodyAsks,
    secondLook: nobodyAsks,
    openTalk: nobodyAsks,
    week: nobodyAsks,
    courseWish: nobodyAsks,
  };
  const services: TutorServices = {
    tutor,
    notes: {
      keep: (body) => {
        if (now.isStoreBroken) return Promise.reject(new Error('The store is full.'));
        kept.push(body);
        return Promise.resolve({ id: `note-${kept.length}` });
      },
      remove: () => Promise.resolve(),
    },
    door: nobodyAsks,
    drafts: { read: () => Promise.resolve(null), write: nobodyAsks, clear: nobodyAsks },
    speechIn: { status: () => Promise.resolve('no'), prepare: nobodyAsks, listen: nobodyAsks },
    arrival: {
      read: () => now.arrival,
      subscribe: () => () => undefined,
      pause: () => undefined,
      goOn: () => undefined,
    },
    FirstModelSheet: () => null,
  };
  return { services, asked, told, kept, now };
}
