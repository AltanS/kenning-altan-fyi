/** How a question is put: how much to think, how many tokens, and what to leave out after a refusal. Pure. */
import { mayLackSchemas, refusedField, type Complaint, type OptionalField } from '../problems';
import { THINKING_ROOM, type AiProblem, type AskRequest, type Dialect, type Effort, type ModelInfo, type SchemaLevel, type Thinking } from '../port';

export interface Question {
  /** The model with what is known about it. The way of asking follows from its caps, the cost from its price. */
  info: ModelInfo;
  request: AskRequest;
}

/** How one try is put. It gets lighter with each field that the provider refuses. */
export interface Plan {
  level: SchemaLevel | null;
  without: readonly OptionalField[];
}

export interface Way {
  dialect: Dialect;
  /** null: no such field is sent. */
  effort: Effort | null;
  plan: Plan;
}

const LETTERS_PER_TOKEN = 3;

const STRENGTH = { none: 0, minimal: 1, low: 2, medium: 3, high: 4 } as const satisfies Record<Effort, number>;

/** 'off': the weakest value. Else the nearest value that still thinks, the weaker one of two. null: send nothing. */
export function effortFor(thinking: Thinking, efforts: readonly Effort[]): Effort | null {
  if (thinking === 'off') return efforts[0] ?? null;
  const far = (effort: Effort): number => Math.abs(STRENGTH[effort] - STRENGTH[thinking]);
  const [nearest] = efforts.filter((effort) => effort !== 'none').toSorted((a, b) => far(a) - far(b) || STRENGTH[a] - STRENGTH[b]);
  return nearest ?? null;
}

/** A guess, and nobody has counted it for our four languages yet. */
export function inputTokensOf({ system, messages, json }: AskRequest): number {
  const schema = json === undefined ? 0 : JSON.stringify(json.schema).length;
  const letters = messages.reduce((sum, message) => sum + message.content.length, system.length + schema);
  return Math.ceil(letters / LETTERS_PER_TOKEN);
}

export function isTooLong(question: Question): boolean {
  const { contextTokens } = question.info.caps;
  return contextTokens !== null && inputTokensOf(question.request) >= contextTokens;
}

/** Only a list, ours or the one of the provider, can say that a model does not think at all. */
const KNOWS_THINKING: ReadonlySet<ModelInfo['capsFrom']> = new Set(['provider', 'bundled']);

/** Whether the model may think although it was told not to. Thinking counts against the limit, so it then gets room. */
export function mayThinkAnyway({ info, request }: Question, { dialect, effort, plan }: Way): boolean {
  if (request.thinking !== 'off') return false;
  if (info.caps.alwaysThinks === true) return true;
  if (effort !== null) return effort !== 'none';
  return dialect.effortField === null || plan.without.includes('effort') || !KNOWS_THINKING.has(info.capsFrom);
}

/**
 * The room is for thinking, and a model that has thought enough would fill the rest with words. So the adapter counts
 * the words that the learner sees and ends the answer here. Generous: no answer that fits the limit is this long, in
 * any of our languages.
 */
export const MOST_LETTERS_PER_TOKEN = 6;

export function mostLetters(question: Question, way: Way): number {
  return mayThinkAnyway(question, way) ? question.request.maxTokens * MOST_LETTERS_PER_TOKEN : Infinity;
}

/** The most tokens to ask for, and never more than the model takes. */
export function limitOf(question: Question, way: Way): number {
  const { info, request } = question;
  const { contextTokens, maxOutputTokens } = info.caps;
  const room = mayThinkAnyway(question, way) ? THINKING_ROOM : 0;
  const left = contextTokens === null ? Infinity : contextTokens - inputTokensOf(request);
  return Math.max(1, Math.min(request.maxTokens + room, maxOutputTokens ?? Infinity, left));
}

export interface Refused {
  complaint: Complaint;
  problem: AiProblem;
  dialect: Dialect;
  /** The ways of asking for JSON that the protocol has. */
  levels: readonly SchemaLevel[];
  /** true: this try sent temperature, which OpenRouter's require_parameters can refuse with a bare 404. */
  hadTemperature?: boolean;
}

/** The same question in a way that costs one refused field less, or null when nothing is left to leave out. */
export function lighter(plan: Plan, { complaint, problem, dialect, levels, hadTemperature = false }: Refused): Plan | null {
  const field = refusedField(complaint);
  if (field !== null && !plan.without.includes(field)) return { ...plan, without: [...plan.without, field] };
  // OpenRouter with require_parameters: true returns 404 without naming a field when the model rejects temperature.
  if (dialect.provider === 'openrouter' && plan.level === 'strict' && complaint.status === 404 && hadTemperature && !plan.without.includes('temperature')) {
    return { ...plan, without: [...plan.without, 'temperature'] };
  }
  if (plan.level === null || !mayLackSchemas(complaint, { provider: dialect.provider, problem })) return null;
  const level = levels[levels.indexOf(plan.level) + 1];
  return level === undefined ? null : { ...plan, level };
}
