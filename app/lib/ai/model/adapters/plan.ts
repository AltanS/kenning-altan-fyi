/** How a question is put: how much to think, how many tokens, and what to leave out after a refusal. Pure. */
import { mayLackSchemas, refusedField, type Complaint, type OptionalField } from '../problems';
import { SCHEMA_LADDER, THINKING_ROOM, type AiProblem, type AskRequest, type Dialect, type Effort, type ModelInfo, type SchemaLevel, type Thinking } from '../port';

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

interface Way {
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

function inputTokensOf({ system, messages, json }: AskRequest): number {
  const schema = json === undefined ? 0 : JSON.stringify(json.schema).length;
  const letters = messages.reduce((sum, message) => sum + message.content.length, system.length + schema);
  return Math.ceil(letters / LETTERS_PER_TOKEN);
}

export function isTooLong(question: Question): boolean {
  const { contextTokens } = question.info.caps;
  return contextTokens !== null && inputTokensOf(question.request) >= contextTokens;
}

/** Whether the model may think although it was told not to. */
function mayThinkAnyway(info: ModelInfo, { dialect, effort, plan }: Way): boolean {
  if (effort !== null) return effort !== 'none';
  return dialect.effortField === null || plan.without.includes('effort') || info.capsFrom === 'default';
}

/** The most tokens to ask for: with room for thinking that nobody can switch off, and never more than the model takes. */
export function limitOf({ info, request }: Question, way: Way): number {
  const { contextTokens, maxOutputTokens } = info.caps;
  const room = request.thinking === 'off' && mayThinkAnyway(info, way) ? THINKING_ROOM : 0;
  const left = contextTokens === null ? Infinity : contextTokens - inputTokensOf(request);
  return Math.max(1, Math.min(request.maxTokens + room, maxOutputTokens ?? Infinity, left));
}

/** The same question in a way that costs one refused field less, or null when nothing is left to leave out. */
export function lighter(plan: Plan, { complaint, problem, dialect }: { complaint: Complaint; problem: AiProblem; dialect: Dialect }): Plan | null {
  const field = refusedField(complaint);
  if (field !== null && !plan.without.includes(field)) return { ...plan, without: [...plan.without, field] };
  if (plan.level === null || !mayLackSchemas(complaint, { provider: dialect.provider, problem })) return null;
  const level = SCHEMA_LADDER[SCHEMA_LADDER.indexOf(plan.level) + 1];
  return level === undefined ? null : { ...plan, level };
}
