/** A small course as models would write it, and models that answer by the name of the step. */
import type { ItemDraft, PartDraft, PlanDraft } from '#app/lib/own-course/draft';
import type { CourseWish } from '#app/lib/own-course/prompts';
import type { Answer, AskInput, MakerState, RunPorts } from '#app/lib/own-course/run';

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

export function newState(overrides: Partial<MakerState> = {}): MakerState {
  return {
    version: 1,
    courseId: 'abcdefgh12345678',
    day: '2026-12-26',
    startedAt: 0,
    wish: WISH,
    models: { advanced: 'a/writer', fast: 'b/solver' },
    limitUsd: 2,
    spentUsd: 0,
    approved: true,
    failedParts: [],
    rewrite: null,
    answers: {},
    writers: {},
    ...overrides,
  };
}

/** Each step answers with its value, at one cent. A step with no value fails the test. */
export function fakePorts(script: Record<string, PlanDraft | PartDraft | ReturnType<typeof solutions> | { rulings: unknown[] } | { said: unknown[] }>, more: Partial<RunPorts> = {}) {
  const asked: string[] = [];
  const saved: MakerState[] = [];
  const ports: RunPorts = {
    async ask({ step }: AskInput): Promise<Answer> {
      asked.push(step);
      const value = script[step];
      if (value === undefined) throw new Error(`no answer for ${step}`);
      return { ok: true, usd: 0.01, text: JSON.stringify(value) };
    },
    save: async (state) => void saved.push(structuredClone(state)),
    wait: async () => undefined,
    priceOf: () => ({ prompt: 1e-6, completion: 10e-6 }),
    isStopped: () => false,
    onPart: () => undefined,
    onSpent: () => undefined,
    ...more,
  };
  return { ports, asked, saved };
}

export const NOTHING_SAID = { said: [] };
export const HAPPY = { plan: PLAN, 'part:1.1': PART, 'solve:1.1.1': solutions(() => ['oturuyor']), 'wrong:1.1': NOTHING_SAID };
