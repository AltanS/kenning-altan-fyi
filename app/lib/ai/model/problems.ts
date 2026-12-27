/**
 * What a failure means. A provider says it with a status and a body, each in its own form, and sometimes with a
 * status of 200 and an error inside. This file reads all of them into one Complaint and names the AiProblem.
 *
 * The words of a provider are read here and go no further.
 */
import { z } from 'zod';

import { jsonValueSchema, type JsonValue } from '#app/lib/json';
import { isJsonObject } from './schema';
import type { AiProblem, Dialect, ProviderId } from './port';

export interface Complaint {
  status: number;
  /** Every machine word in it: codes, types, reasons, names of fields. */
  codes: readonly string[];
  text: string;
  /** null: not said, or hidden from a browser. */
  retryAfterMs: number | null;
}

// ───────────────────────── reading ─────────────────────────

const wordSchema = z.union([z.string(), z.number()]).nullish().catch(null);
/** Google sends a list. Anthropic sends one object, and its word is finer than the type of the error. */
const detailsSchema = z.union([
  z.array(z.object({ reason: wordSchema, retryDelay: z.string().nullish().catch(null) })),
  z.object({ error_code: wordSchema }).transform(({ error_code: reason }) => [{ reason, retryDelay: null }]),
]);
const partSchema = z.object({
  code: wordSchema,
  type: wordSchema,
  status: wordSchema,
  param: wordSchema,
  message: z.string().nullish().catch(null),
  metadata: z.object({ error_type: wordSchema, raw: z.string().nullish().catch(null) }).nullish().catch(null),
  details: detailsSchema.nullish().catch(null),
});
const detailSchema = z.union([z.string(), z.array(z.object({ msg: z.string().nullish().catch(null), loc: z.array(wordSchema).nullish().catch(null) }))]);
/** OpenAI, Anthropic, OpenRouter, Google and llama.cpp use "error". Mistral uses "detail", or the fields at the root as old vLLM does. */
const bodySchema = partSchema.extend({
  error: z.union([z.string(), partSchema]).nullish().catch(null),
  detail: detailSchema.nullish().catch(null),
});

type ErrorPart = z.infer<typeof partSchema>;
type ErrorDetail = z.infer<typeof detailSchema>;

/** The finest word first: the first one that is known names the problem. */
function codesOf(part: ErrorPart): (string | number | null | undefined)[] {
  return [...(part.details ?? []).map((one) => one.reason), part.code, part.type, part.status, part.param, part.metadata?.error_type];
}

function wordsOf(detail: ErrorDetail): string {
  return Array.isArray(detail) ? detail.map((one) => [...(one.loc ?? []), one.msg].join(' ')).join('. ') : detail;
}

/** Google hides the header and writes "34.07s" into the body. */
function delayIn(part: ErrorPart): number | null {
  const seconds = Number.parseFloat(part.details?.find((one) => one.retryDelay)?.retryDelay ?? '');
  return seconds > 0 ? Math.round(seconds * 1000) : null;
}

/** OpenRouter puts the upstream provider's raw error JSON or text inside metadata.raw. */
function rawComplaint(raw: string, status: number): Complaint {
  try {
    const parsed = jsonValueSchema.safeParse(JSON.parse(raw));
    if (parsed.success && (Array.isArray(parsed.data) || isJsonObject(parsed.data))) return readComplaintValue(parsed.data, status, false);
  } catch {
    // Plain text from an upstream proxy or server.
  }
  return { status, codes: [], text: raw, retryAfterMs: null };
}

function readComplaintValue(value: JsonValue, status: number, followRaw: boolean): Complaint {
  // Google sends its error in a list of one.
  const read = bodySchema.safeParse(Array.isArray(value) ? value[0] : value);
  if (!read.success) return { status, codes: [], text: '', retryAfterMs: null };
  const { error, detail, ...root } = read.data;
  const inner = z.string().safeParse(error);
  const parts = [root, partSchema.safeParse(error).data].filter((part) => part !== undefined);
  const upstream = followRaw
    ? parts.flatMap((part) => (part.metadata?.raw ? [rawComplaint(part.metadata.raw, status)] : []))
    : [];
  const ownCodes = parts.flatMap(codesOf).filter((word) => word !== null && word !== undefined).map(String);
  return {
    status,
    codes: [...upstream.flatMap((one) => one.codes), ...ownCodes],
    text: [...parts.map((part) => part.message), inner.data, detail ? wordsOf(detail) : null, ...upstream.map((one) => one.text)].filter(Boolean).join(' '),
    retryAfterMs: parts.map(delayIn).find((delay) => delay !== null) ?? upstream.map((one) => one.retryAfterMs).find((delay) => delay !== null) ?? null,
  };
}

/** The complaint in a JSON value: a whole body, or the value of "error" inside an answer. */
export function complaintIn(value: JsonValue, status: number): Complaint {
  return readComplaintValue(value, status, true);
}

/** An error inside an answer of status 200. OpenRouter writes the status into "code". */
export function complaintInside(error: JsonValue): Complaint {
  const complaint = complaintIn(error, 502);
  const status = complaint.codes.map(Number).find((code) => code >= 400 && code < 600);
  return { ...complaint, status: status ?? 502 };
}

/** Seconds, or a date. */
function retryAfterOf(headers: Headers): number | null {
  const header = headers.get('Retry-After');
  if (header === null) return null;
  const seconds = Number(header);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
  return ms > 0 ? Math.round(ms) : null;
}

export async function readComplaint(response: Response): Promise<Complaint> {
  const body = await jsonOf(response);
  const complaint = complaintIn(body, response.status);
  return { ...complaint, retryAfterMs: retryAfterOf(response.headers) ?? complaint.retryAfterMs };
}

async function jsonOf(response: Response): Promise<JsonValue> {
  try {
    return jsonValueSchema.parse(await response.json());
  } catch {
    // A page of a proxy, or a body that broke off. The status still says enough.
    return null;
  }
}

// ───────────────────────── naming ─────────────────────────

const BY_CODE: ReadonlyMap<string, AiProblem> = new Map<string, AiProblem>([
  ['authentication', 'key-rejected'],
  ['authentication_error', 'key-rejected'],
  ['invalid_api_key', 'key-rejected'],
  ['API_KEY_INVALID', 'key-rejected'],
  ['insufficient_quota', 'no-funds'],
  ['credit_balance_exhausted', 'no-funds'],
  ['billing_error', 'no-funds'],
  ['billing_hard_limit_reached', 'no-funds'],
  ['token_limit_exceeded', 'no-funds'],
  // Anthropic: the limit that the learner or the contract has set. Its type says "rate limit", and no wait helps.
  ['enforced_spend_limit_reached', 'no-funds'],
  ['contract_spend_limit_reached', 'no-funds'],
  ['context_length_exceeded', 'too-long'],
  ['exceed_context_size_error', 'too-long'],
  ['string_too_long', 'too-long'],
  ['payload_too_large', 'too-long'],
  ['request_too_large', 'too-long'],
  ['max_tokens_exceeded', 'cut-off'],
  ['model_not_found', 'model-not-found'],
  ['not_found_error', 'model-not-found'],
  ['invalid_model', 'model-not-found'],
  ['content_policy_violation', 'refused'],
  ['refusal', 'refused'],
  ['rate_limit_exceeded', 'rate-limited'],
  ['rate_limit_error', 'rate-limited'],
  ['provider_overloaded', 'overloaded'],
  ['provider_unavailable', 'overloaded'],
  ['overloaded_error', 'overloaded'],
]);

const ABOUT_KEY = /api[ _-]?key|authorization|credential/iu;
/** Not "quota" and not "billing": Google writes both into a plain rate limit. */
const ABOUT_FUNDS = /credit balance|insufficient (?:credit|balance|fund)|out of credits|usage limits|spend(?:ing)? (?:limit|cap)/iu;
/** The key is good. An organisation at Anthropic can shut out every web page, and says so with the status of a bad key. */
const SHUTS_OUT_PAGES = /CORS requests are not allowed/iu;
const ABOUT_LENGTH = /context (?:length|size|window)|maximum context|input token count|prompt is too long|too many tokens/iu;
const NO_SUCH_MODEL = /\bmodel\b.*(?:not (?:found|exist|a valid|available|supported)|does not exist|unknown|no longer)|(?:invalid|unknown|no such) model|not a valid model/iu;

function ofForbidden(text: string): AiProblem {
  if (/limit|credit|budget/iu.test(text)) return 'no-funds';
  return ABOUT_KEY.test(text) || /permission|project/iu.test(text) ? 'key-rejected' : 'refused';
}

function ofBadRequest(text: string): AiProblem {
  if (ABOUT_LENGTH.test(text)) return 'too-long';
  return NO_SUCH_MODEL.test(text) ? 'model-not-found' : 'failed';
}

export function problemOf({ status, codes, text, retryAfterMs }: Complaint, dialect: Dialect): AiProblem {
  // With a Retry-After, 402 means too much is in flight and not that the money is gone.
  if (status === 402) return retryAfterMs === null ? 'no-funds' : 'rate-limited';
  if (status === 401 && SHUTS_OUT_PAGES.test(text)) return 'not-supported';
  const named = codes.map((code) => BY_CODE.get(code)).find((problem) => problem !== undefined);
  if (named !== undefined) return named;
  if (status === 401) return 'key-rejected';
  if (dialect.badKeyStatus.includes(status) && ABOUT_KEY.test(text)) return 'key-rejected';
  if (status < 500 && ABOUT_FUNDS.test(text)) return 'no-funds';
  if (status === 403) return ofForbidden(text);
  if (status === 404) return 'model-not-found';
  if (status === 413) return 'too-long';
  if (status === 429) return 'rate-limited';
  if (status === 408 || status >= 500) return 'overloaded';
  return ofBadRequest(text);
}

// ───────────────────────── a field that is not taken ─────────────────────────

/** Fields of a question that it can do without. */
export type OptionalField = 'effort' | 'temperature' | 'usage';

const NAMES_FIELD: readonly { field: OptionalField; words: RegExp }[] = [
  { field: 'usage', words: /stream_options|include_usage/iu },
  { field: 'temperature', words: /temperature/iu },
  { field: 'effort', words: /reasoning|effort|think/iu },
];

function isBadRequest({ status }: Complaint): boolean {
  return status === 400 || status === 404 || status === 422;
}

/** The field that a provider names as the one it does not take. It refused before any work, so asking without it is free. */
export function refusedField(complaint: Complaint): OptionalField | null {
  if (!isBadRequest(complaint)) return null;
  const said = [...complaint.codes, complaint.text].join(' ');
  return NAMES_FIELD.find(({ words }) => words.test(said))?.field ?? null;
}

const NOT_ABOUT_JSON: ReadonlySet<AiProblem> = new Set<AiProblem>(['key-rejected', 'no-funds', 'too-long', 'refused', 'rate-limited']);

/**
 * Whether the way of asking for JSON may be the reason. Few providers say so, so any bad request counts. A 503
 * counts at OpenRouter alone: there it can mean that no provider takes these fields, elsewhere it means "busy".
 */
export function mayLackSchemas(complaint: Complaint, { provider, problem }: { provider: ProviderId; problem: AiProblem }): boolean {
  if (NOT_ABOUT_JSON.has(problem)) return false;
  if (isBadRequest(complaint)) return true;
  return provider === 'openrouter' && complaint.status === 503 && complaint.retryAfterMs === null && !complaint.codes.includes('provider_overloaded');
}
