/**
 * What a fake provider does, in words that hold for every protocol. The name of the model picks the case, for example
 * "case:rate-limit-then-ok", because a local server allows no header of ours. Each fake says it in its own protocol.
 */
import type { SchemaLevel } from '#app/lib/ai/model/port';
import type { OptionalField } from '#app/lib/ai/model/problems';

export type FakeTrouble = 'bad-key' | 'no-funds' | 'in-flight' | 'unknown-model' | 'rate-limited' | 'overloaded' | 'too-long';

export interface FakeAnswer {
  text: readonly string[];
  finish: 'stop' | 'length' | 'refusal';
  /** Where the thinking stands: nowhere, in a field of its own, in a list inside the content, in the text between marks. */
  thinks: 'no' | 'apart' | 'in-list' | 'in-text';
  usage: 'tokens' | 'bill' | 'none';
  /** What happens after the text. 'breaks': the connection ends. 'fails': an error of the provider. */
  end: 'whole' | 'breaks' | 'fails';
  /** Before the first byte. */
  waitMs: number;
}

export interface FakeRefusal {
  trouble: FakeTrouble;
  retryAfterS: number | null;
}

export type FakeAct = FakeAnswer | FakeRefusal;

export interface FakeCase {
  /** The best way of asking for JSON that this model takes. */
  takes: SchemaLevel;
  refuses: readonly OptionalField[];
  /** One for each question that is not refused, in turn. The last one stays. */
  acts: readonly FakeAct[];
}

const SENTENCE = ['It is ', 'raining ', 'today.'] as const;
export const SAID = SENTENCE.join('');
export const JSON_SAID = '{"word":"Regen","article":"der"}';
export const THOUGHT = 'SECRET THOUGHT';
export const FAKE_USAGE = { inputTokens: 100, outputTokens: 20, usd: 0.0123 } as const;

const ANSWER: FakeAnswer = { text: SENTENCE, finish: 'stop', thinks: 'no', usage: 'tokens', end: 'whole', waitMs: 0 };
const JSON_ANSWER: FakeAnswer = { ...ANSWER, text: ['{"word":"Regen",', '"article":"der"}'] };
const CASE: FakeCase = { takes: 'strict', refuses: [], acts: [ANSWER] };

const answering = (change: Partial<FakeAnswer>): FakeCase => ({ ...CASE, acts: [{ ...ANSWER, ...change }] });
const refusing = (trouble: FakeTrouble, retryAfterS: number | null = null): FakeCase => ({ ...CASE, acts: [{ trouble, retryAfterS }] });
const refusingOnce = (trouble: FakeTrouble, retryAfterS: number | null = null): FakeCase => ({ ...CASE, acts: [{ trouble, retryAfterS }, ANSWER] });

export const CASES = {
  plain: CASE,
  'thinks-apart': answering({ thinks: 'apart' }),
  'thinks-in-list': answering({ thinks: 'in-list' }),
  'thinks-in-text': answering({ thinks: 'in-text' }),
  'strict-json': { ...CASE, acts: [JSON_ANSWER] },
  'json-only': { ...CASE, takes: 'json', acts: [JSON_ANSWER] },
  'no-json': { ...CASE, takes: 'none', acts: [JSON_ANSWER] },
  'code-fence': { ...CASE, acts: [{ ...JSON_ANSWER, text: ['```json\n', JSON_SAID, '\n```'] }] },
  cut: answering({ finish: 'length' }),
  /** It thinks until its room is used up, and has said nothing by then. */
  'only-thinks': answering({ finish: 'length', thinks: 'apart', text: [] }),
  /** The same at a server that calls it an ordinary end. */
  'only-thinks-and-stops': answering({ thinks: 'apart', text: [] }),
  refusal: answering({ finish: 'refusal', text: [] }),
  bill: answering({ usage: 'bill' }),
  'no-numbers': answering({ usage: 'none' }),
  slow: answering({ waitMs: 60_000 }),
  'stream-breaks': answering({ end: 'breaks' }),
  'fails-in-stream': answering({ end: 'fails' }),
  'fails-before-words': { ...CASE, acts: [{ ...ANSWER, text: [], end: 'fails' }, ANSWER] },
  'no-effort': { ...CASE, refuses: ['effort'] },
  'no-temperature': { ...CASE, refuses: ['temperature'] },
  'bad-key': refusing('bad-key'),
  'no-funds': refusing('no-funds'),
  'in-flight-then-ok': refusingOnce('in-flight', 2),
  'unknown-model': refusing('unknown-model'),
  'too-long': refusing('too-long'),
  'rate-limit-then-ok': refusingOnce('rate-limited', 7),
  'rate-limit': refusing('rate-limited'),
  'overloaded-then-ok': refusingOnce('overloaded'),
} as const satisfies Record<string, FakeCase>;

export type CaseName = keyof typeof CASES;

function isCaseName(name: string): name is CaseName {
  return Object.hasOwn(CASES, name);
}

export const CASE_NAMES: readonly CaseName[] = Object.keys(CASES).filter(isCaseName);

export const modelOf = (name: CaseName): string => 'case:' + name;

/** null: the model of a question that names no case. */
export function caseOf(model: string): FakeCase | null {
  const name = model.replace(/^case:/u, '');
  return isCaseName(name) ? CASES[name] : null;
}

/** Reads the acts of each model in turn, for one fake. */
export function createStage(): (model: string, scene: FakeCase) => FakeAct {
  const turns = new Map<string, number>();
  return (model, { acts }) => {
    const turn = turns.get(model) ?? 0;
    turns.set(model, turn + 1);
    const act = acts[Math.min(turn, acts.length - 1)];
    if (act === undefined) throw new Error('The case ' + model + ' has no act.');
    return act;
  };
}
