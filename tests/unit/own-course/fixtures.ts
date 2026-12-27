/** A small course as models would write it, and models that answer by the name of the step. */
import type { ConnectionState, ConnectionView, ModelPort, Roles } from '#app/lib/ai/model/port';
import type { ItemDraft, PartDraft, PlanDraft, ReadingDraft } from '#app/lib/own-course/draft';
import { factsAbout, type MakerPort, type PageModels } from '#app/lib/own-course/model-facts';
import type { CourseWish } from '#app/lib/own-course/prompts';
import type { MakerModels, MakerState, RunPorts } from '#app/lib/own-course/run';
import { createFakeModelPort, FAKE_MODELS, type FakeReply } from '../../support/fake-model-port';

export const WISH: CourseWish = { request: 'the ending -de', lang: 'tr', explainIn: 'en', level: 'A1' };

export const PLAN: PlanDraft = {
  answer: 'course',
  reply: null,
  choices: null,
  title: 'Where something is',
  goal: 'Say where a thing is.',
  name: 'bulunma durumu, locative',
  level: 'A1',
  assumes: [],
  parts: [{ title: 'At home', goal: 'Say where you are.', teaches: '-de', leavesOut: 'the rest', scene: 'At home.' }],
  notHere: '',
  tags: ['locative'],
  rough: false,
};

const PLACES = ['Ankara', 'İzmir', 'Bursa', 'Konya', 'Adana', 'Mersin', 'Sivas', 'Kars', 'Edirne', 'Sinop'];

export function item(place: string): ItemDraft {
  return {
    type: 'gap',
    sentence: `Ali ${place} ___.`,
    hint: null,
    answers: ['oturuyor'],
    before: null,
    other: [],
    situation: null,
    meaning: `Ali lives in ${place}.`,
    wrong: [{ answer: 'oturuyorum', mistake: 'person' }],
    why: null,
  };
}

export const PART: PartDraft = {
  rule: {
    short: 'The ending says where.',
    body: 'Put {-de} on a place.',
    table: null,
    examples: [
      { target: 'Ev|de|yim.', meaning: 'I am at home.' },
      { target: 'Okul|da|sın.', meaning: 'You are at school.' },
    ],
    mixUp: null,
  },
  mistakes: [{ id: 'person', say: 'The ending must fit the person.' }],
  words: [],
  items: PLACES.map(item),
  dialogue: null,
};

export const solutions = (answers: (id: string) => string[], count = PART.items.length) => ({
  solved: Array.from({ length: count }, (_none, index) => {
    const id = `1.${String(index + 1).padStart(2, '0')}`;
    return { id, answers: answers(id), remark: null };
  }),
});

/** A dear model writes, a cheaper one of another company reads. */
export const MODELS: MakerModels = { advanced: FAKE_MODELS.capable.ref, fast: FAKE_MODELS.middle.ref };
/** The model file of the device reads. */
export const DEVICE_READS: MakerModels = { advanced: FAKE_MODELS.capable.ref, fast: FAKE_MODELS.small.ref };
/** The model file of the device does both. */
export const DEVICE_ONLY: MakerModels = { advanced: FAKE_MODELS.small.ref, fast: FAKE_MODELS.small.ref };

export function newState(overrides: Partial<MakerState> = {}): MakerState {
  return {
    version: 2,
    courseId: 'abcdefgh12345678',
    day: '2026-12-26',
    startedAt: 0,
    wish: WISH,
    size: 'course',
    models: MODELS,
    limitUsd: 2,
    spentUsd: 0,
    approved: true,
    failedParts: [],
    rewrite: null,
    answers: {},
    writers: {},
    cuts: {},
    openChecks: [],
    ...overrides,
  };
}

type Step = PlanDraft | PartDraft | ReturnType<typeof solutions> | { rulings: unknown[]; texts?: unknown[] } | { said: unknown[] } | { wrong: ReadingDraft['wrong'] };
type Reply = Step | FakeReply;
/** What each step answers. A reply of the fake port stands for a problem, a step with no value fails the test. A list is read in turn, and its last one stays. */
export type Script = Record<string, Reply | readonly Reply[]>;

/** An answer that filled its room before it was whole. */
export const CUT: FakeReply = { text: '{"solved": [{"id": "1.0', finish: 'length' };

function isInTurn(replies: Script[string]): replies is readonly Reply[] {
  return Array.isArray(replies);
}

function replyOf(step: Reply): FakeReply {
  // Most tests rule on exercises and say nothing about the card.
  if ('rulings' in step) return { text: JSON.stringify({ texts: [], ...step }) };
  return 'problem' in step || 'text' in step ? step : { text: JSON.stringify(step) };
}

const READY: ConnectionState = { state: 'ready', account: null, isKeyKept: true, models: 1 };

/** One connection for each fake model, and the roles as a test sets them. */
export function connectionsWith(roles: Partial<Roles> = {}, states: Record<string, ConnectionState> = {}): PageModels['connections'] {
  const views = Object.values(FAKE_MODELS).map(({ connection }): ConnectionView => Object.assign(structuredClone(connection), { status: states[connection.provider] ?? READY }));
  return {
    list: async () => views,
    roles: async () => ({ tutor: null, fast: null, advanced: null, ...roles }),
    subscribe: () => () => undefined,
  };
}

/** The page's end of the maker's port, as the app has it, over a fake router. */
export function makerPortOver(port: ModelPort): MakerPort {
  return { ask: port.ask, about: (ref) => factsAbout({ port, connections: connectionsWith(), classes: {}, ref }), words: async () => null };
}

/** `asked` holds the names of the steps in the order of their questions. */
export function scripted(script: Script) {
  const asked: string[] = [];
  const port = createFakeModelPort(({ request: { purpose } }) => {
    asked.push(purpose);
    const replies = script[purpose] ?? [];
    const times = asked.filter((step) => step === purpose).length;
    const step = isInTurn(replies) ? (replies[times - 1] ?? replies.at(-1)) : replies;
    if (step === undefined) throw new Error(`no answer for ${purpose}`);
    return replyOf(step);
  });
  return { port, asked };
}

export function fakePorts(script: Script, more: Partial<RunPorts> = {}) {
  const { port, asked } = scripted(script);
  const saved: MakerState[] = [];
  const ports: RunPorts = {
    ...makerPortOver(port),
    save: async (state) => void saved.push(structuredClone(state)),
    wait: async () => undefined,
    isStopped: () => false,
    onPart: () => undefined,
    onSpent: () => undefined,
    ...more,
  };
  return { ports, port, asked, saved };
}

export const NOTHING_SAID = { said: [] };
export const NOTHING_WRONG = { wrong: [] };
export const HAPPY = { plan: PLAN, 'part:1.1': PART, 'solve:1.1.1': solutions(() => ['oturuyor']), 'wrong:1.1': NOTHING_SAID, 'read:1.1': NOTHING_WRONG } satisfies Script;
