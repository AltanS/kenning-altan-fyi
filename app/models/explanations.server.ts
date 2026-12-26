/**
 * The explain ledger: every attempt to have a model answer one question about
 * words, and the structured answer the successful ones carry.
 *
 * THE DATABASE IS A PARAMETER, NEVER AN IMPORT.
 *   The same rule the dictionary queries, the run ledger and the phrase ledger
 *   follow, for the same reason: `drizzle/db.ts` opens a connection pool at
 *   module load, and this module is reached from three directions, a route
 *   loader holding `getRawDb()`, a workflow handler, and the unit tier, which
 *   has no database at all. Only the TYPE is imported, so importing this file
 *   opens nothing.
 *
 * NO NEW ANSWER IS WRITTEN. The rows from before are still read. The one write that
 * is left marks a waiting row as ended, in `ended-runs.server.ts`.
 *
 * THE ANSWER IS PARSED ON THE WAY OUT, NOT ASSERTED.
 *   The column is `jsonb`, so Drizzle hands back an unknown document. Asserting
 *   `Explanation` onto it would mean one bad row, written by an older prompt
 *   version or repaired by hand, renders as a card with undefined fields in it.
 *   `explanationSchema.safeParse` is the boundary instead: a row that does not
 *   decode is treated as an answer this installation cannot show, which
 *   reads as "nothing is coming".
 *
 * IT HOLDS NO READER. No account id, no session id, no device id, and no
 * function here takes one. See the header of `drizzle/schema/explanations.ts`.
 */

import { and, desc, eq, or } from 'drizzle-orm';
import { z } from 'zod';

import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import type { JsonValue } from '#app/lib/json';
import { explanationSchema, type Explanation } from '#app/lib/llm/explain-schema';
import { createComponentLogger } from '#app/lib/logger';
import { explanations } from '#drizzle/schema';

const log = createComponentLogger('explanations');

/**
 * The four states an explanation row can be in.
 *
 * `pending` is written by the request that enqueued the job, before the enqueue
 * returns. Everything else is terminal and is written exactly once, by the job.
 * `budget` is separated from `failed` because the two mean opposite things to a
 * reader: one is "come back tomorrow", the other is "try again".
 */
export const EXPLAIN_STATUSES = ['pending', 'ok', 'failed', 'budget'] as const;

/** One explanation row's state. See `EXPLAIN_STATUSES`. */
export type ExplainStatus = (typeof EXPLAIN_STATUSES)[number];

/** One explanation row, as the resolver and the job read it. */
export interface ExplanationView {
  id: string;
  from: string;
  to: string;
  question: string;
  questionNormalized: string;
  status: ExplainStatus;
  /** The parsed document, on an `ok` row whose stored answer still decodes. Null otherwise. */
  answer: Explanation | null;
  provider: string;
  model: string;
  promptVersion: number;
  /** USD, or null when neither pricing source could put a number on the call. */
  costUsd: number | null;
  latencyMs: number | null;
  error: string | null;
  createdAt: Date;
  finishedAt: Date | null;
}

/** The columns every read in this file selects, so the views cannot drift apart. */
const EXPLANATION_COLUMNS = {
  id: explanations.id,
  from: explanations.fromLanguageCode,
  to: explanations.toLanguageCode,
  question: explanations.question,
  questionNormalized: explanations.questionNormalized,
  status: explanations.status,
  answer: explanations.answer,
  provider: explanations.provider,
  model: explanations.model,
  promptVersion: explanations.promptVersion,
  costUsd: explanations.costUsd,
  latencyMs: explanations.latencyMs,
  error: explanations.error,
  createdAt: explanations.createdAt,
  finishedAt: explanations.finishedAt,
};

/**
 * One selected row, before the three conversions below are applied.
 *
 * Written out rather than inferred from `EXPLANATION_COLUMNS`, so the places
 * that differ from `ExplanationView` are visible: `status` is still a plain
 * string here, `costUsd` is still the `numeric` column's string, and `answer` is
 * still an undecoded document.
 */
interface ExplanationRow {
  id: string;
  from: string;
  to: string;
  question: string;
  questionNormalized: string;
  status: string;
  answer: JsonValue | null;
  provider: string;
  model: string;
  promptVersion: number;
  costUsd: string | null;
  latencyMs: number | null;
  error: string | null;
  createdAt: Date;
  finishedAt: Date | null;
}

/**
 * The status text, narrowed.
 *
 * The check constraint on the table is what makes this total, and the fallback
 * is `failed` rather than a throw: a status the constraint somehow let through
 * must not take down a pane, and `failed` is the reading that stops one waiting
 * forever.
 */
function toStatus(value: string): ExplainStatus {
  const parsed = z.enum(EXPLAIN_STATUSES).safeParse(value);
  if (parsed.success) return parsed.data;
  log.warn('An explanation row carries a status the code does not know', { status: value });
  return 'failed';
}

/**
 * The stored document, decoded, or null when it is absent or does not decode.
 *
 * IT TAKES `JsonValue`, NOT `unknown`, WHICH IS WHY THE COLUMN IS `$type`d. A
 * bare `jsonb` column selects as `unknown`, and a function taking one either
 * asserts a shape onto it or leaves its input unparsed. The column says what a
 * jsonb column holds, and the parse below turns that into a domain value.
 *
 * A ROW THAT DOES NOT DECODE IS NOT AN ANSWER. It is treated as an `ok` row with
 * nothing in it, which the resolver reads as `none`: the reader sees the screen
 * for a question nobody has asked yet and the guards decide whether to ask
 * again. Rendering an undecodable document would put undefined fields on a card.
 *
 * EXPORTED FOR THE PUBLIC BROWSE MODEL, which selects the column itself and must
 * drop a row by the SAME rule. A second decode there would be a second reading
 * of what counts as an answer, and the private page and the public one would
 * disagree about the same row.
 */
export function toAnswer(value: JsonValue | null, id: string): Explanation | null {
  if (value === null) return null;
  const parsed = explanationSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  log.warn('An explanation row carries an answer this version cannot read', { id });
  return null;
}

/**
 * `numeric` arrives as a string, and the conversion happens here, once.
 *
 * Postgres `numeric` holds values a JavaScript number cannot represent exactly,
 * so Drizzle carries the column as a string in both directions. This module is
 * the boundary where that string becomes a number, the same way
 * `app/models/phrase-runs.server.ts` is the boundary for its own column.
 */
function toCostUsd(value: string | null): number | null {
  return value === null ? null : Number(value);
}

function toView(row: ExplanationRow): ExplanationView {
  return {
    ...row,
    status: toStatus(row.status),
    answer: toAnswer(row.answer, row.id),
    costUsd: toCostUsd(row.costUsd),
  };
}

/**
 * The same three parts, with the languages as plain strings.
 *
 * IT EXISTS FOR THE ROWS THAT CAME BACK OUT OF A TABLE. Both direction columns
 * are `text` on purpose, here and on `explanation_asks`, so a row written while
 * a language was served stays readable after it is withdrawn. A caller holding
 * such a row has two strings and no way to prove they are still served, and
 * narrowing them just to look one up would be a check with nothing behind it:
 * the query is an equality test on a text column either way.
 */
export interface ExplanationKeyParts {
  from: string;
  to: string;
  questionNormalized: string;
}

/** The three conditions every read below shares. */
function keyCondition(key: ExplanationKeyParts) {
  return and(
    eq(explanations.fromLanguageCode, key.from),
    eq(explanations.toLanguageCode, key.to),
    eq(explanations.questionNormalized, key.questionNormalized),
  );
}

/**
 * A key as one string, so a list screen can look its rows up in a map.
 *
 * `JSON.stringify` OVER A JOIN, because a question may contain any character at
 * all, including whatever separator a join would pick. An encoding that can be
 * ambiguous eventually is, and the collision would show one reader's row under
 * another question.
 *
 * @param key One direction and one folded question.
 * @returns The map key.
 */
export function explanationKeyString(key: ExplanationKeyParts): string {
  return JSON.stringify([key.from, key.to, key.questionNormalized]);
}

/** Where one question stands, as a list screen needs to say it in one line. */
export interface ExplanationStanding {
  /** The latest row's status, or `ok` whenever a readable answer exists at all. */
  status: ExplainStatus;
  /** The answer, when this installation holds one it can still read. */
  answer: Explanation | null;
}

/**
 * Where each of many questions stands, in two queries rather than two per row.
 *
 * IT IS `resolveExplainPanel`'S PRECEDENCE, APPLIED IN BULK. The answered read
 * wins over the state read, so a failed retry cannot hide an answer this
 * installation has already paid for. That is the rule the pane follows, and the
 * rule the detail page will follow when the reader opens the row: a list that
 * disagreed with the page it links to would be worse than a list with no
 * preview on it at all.
 *
 * `DISTINCT ON` IS WHAT KEEPS THIS TO TWO QUERIES. Postgres returns the first
 * row of each group under the stated order, so ordering by the three key columns
 * and then `created_at desc` yields the latest row per key directly.
 *
 * AN EMPTY KEY LIST IS ANSWERED WITHOUT A QUERY, and that is a correctness guard
 * rather than an optimisation: `or()` over nothing is undefined, which would
 * drop the WHERE clause and read the whole table.
 *
 * @param db The database handle.
 * @param keys The questions on one page.
 * @returns A map from `explanationKeyString` to where that question stands. A
 *   key nothing has ever been written for is absent from the map.
 */
export async function explanationStandings(
  db: DictionaryDb,
  keys: readonly ExplanationKeyParts[],
): Promise<Map<string, ExplanationStanding>> {
  const standings = new Map<string, ExplanationStanding>();
  if (keys.length === 0) return standings;

  const groupBy = [explanations.fromLanguageCode, explanations.toLanguageCode, explanations.questionNormalized];
  const anyKey = or(...keys.map(keyCondition));

  const [latest, answered] = await Promise.all([
    db
      .selectDistinctOn(groupBy, EXPLANATION_COLUMNS)
      .from(explanations)
      .where(anyKey)
      .orderBy(...groupBy, desc(explanations.createdAt)),
    db
      .selectDistinctOn(groupBy, EXPLANATION_COLUMNS)
      .from(explanations)
      .where(and(anyKey, eq(explanations.status, 'ok')))
      .orderBy(...groupBy, desc(explanations.createdAt)),
  ]);

  for (const row of latest.map(toView)) {
    standings.set(explanationKeyString(row), { status: row.status, answer: row.answer });
  }
  // SECOND, SO IT WINS. An answered row is the answer whatever a later attempt
  // did.
  for (const row of answered.map(toView)) {
    if (row.answer === null) continue;
    standings.set(explanationKeyString(row), { status: 'ok', answer: row.answer });
  }

  return standings;
}
