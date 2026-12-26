/**
 * The operator's half of the questions that were public (M200 spec 03).
 *
 * The public pages and their report form have ended. What is left is the screen on
 * which the owner sees what was reported and what was taken down, and can change
 * the second.
 *
 * WHAT THIS FILE HOLDS IN PLACE
 *   1. A HIDE IS KEYED ON THE QUESTION, AND THAT IS ONLY OBSERVABLE OVER TIME.
 *      The ledger is append only, so a newer answered row can open under a key
 *      that is already hidden. If the hide were per row, that new row would bring
 *      the question back with nobody deciding it. The case below writes exactly
 *      that row and looks again.
 *   2. THE OPERATOR SCREEN IS GATED, and the gate is run rather than read: the
 *      superadmin middleware is put to an ordinary account and must refuse it.
 *
 * ISOLATION. Two accounts, the ledger rows, one report and the moderation rows
 * written here, all deleted in `after()`. The moderation table has no foreign key,
 * so its rows are deleted by key.
 *
 * THE PRECONDITION IS A REACHABLE DATABASE. `DB_HOST`, nothing else.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { RouterContextProvider, type MiddlewareFunction } from 'react-router';

import type { RouteConfigEntry } from '@react-router/dev/routes';

import routes from '../../app/routes';
import { closePool, getRawDb, poolInitialized } from '../../drizzle/db';
import {
  explanationModeration,
  explanationReports,
  explanations,
  users,
} from '../../drizzle/schema';
import { action as operatorAction, loader as operatorLoader } from '../../app/routes/super/explanations';
import { superadminMiddleware } from '../../app/middleware/auth';
import { userContext, type AuthenticatedUser } from '../../app/middleware/context';

const DB_HOST = process.env.DB_HOST;

const db = getRawDb();

const FROM = 'tr';
const TO = 'es';

/** A second answer language for the same words. It makes a second cache key out of one question. */
const SECOND_TO = 'en';

/** Every question this file writes carries this, so a stray row is traceable to it. */
const RUN = randomUUID().slice(0, 8);

const REPORTED_ID = randomUUID();
const HIDEABLE_ID = randomUUID();
/** A SECOND answered row opened under the hidden question's key, after the hide. */
const HIDEABLE_RETRY_ID = randomUUID();

/** One question answered under TWO pairs. The hide names one key, so only one of them may come down. */
const PAIR_SPLIT_HIDDEN_ID = randomUUID();
const PAIR_SPLIT_VISIBLE_ID = randomUUID();

/** A row hidden with the reason box left empty, which the column must record as nothing at all. */
const EMPTY_REASON_ID = randomUUID();

const HIDEABLE_QUESTION = `zz-hideable-${RUN}`;
const PAIR_SPLIT_QUESTION = `zz-pair-split-${RUN}`;
const EMPTY_REASON_QUESTION = `zz-empty-reason-${RUN}`;
const REPORTED_QUESTION = `zz-reported-${RUN}`;

/** Every question this file hides. The moderation table has no foreign key, so `after()` deletes by these. */
const HIDDEN_QUESTIONS = [HIDEABLE_QUESTION, PAIR_SPLIT_QUESTION, EMPTY_REASON_QUESTION];

/** Every ledger row this file writes, including the one a test opens later. */
const EVERY_ID = [
  REPORTED_ID,
  HIDEABLE_ID,
  HIDEABLE_RETRY_ID,
  PAIR_SPLIT_HIDDEN_ID,
  PAIR_SPLIT_VISIBLE_ID,
  EMPTY_REASON_ID,
];

let operator: AuthenticatedUser = { id: 0, email: '', isSuperadmin: true };
let ordinaryReader: AuthenticatedUser = { id: 0, email: '', isSuperadmin: false };

function at(minutes: number): Date {
  return new Date(Date.UTC(2031, 2, 1, 0, minutes, 0));
}

async function seedUser(label: string, isSuperadmin: boolean): Promise<AuthenticatedUser> {
  const email = `zz-report-${label}-${randomUUID()}@example.invalid`;
  const [row] = await db
    .insert(users)
    .values({
      email,
      passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxyz012345678901234567890123456789',
      emailVerifiedAt: new Date(),
      isSuperadmin,
    })
    .returning({ id: users.id });
  if (!row) throw new Error(`failed to seed the ${label} fixture account`);
  return { id: row.id, email, isSuperadmin };
}

function answeredRow(id: string, question: string, createdAt: Date) {
  return {
    id,
    fromLanguageCode: FROM,
    toLanguageCode: TO,
    question,
    questionNormalized: question,
    status: 'ok',
    answer: {
      answer: `a fixture answer for ${question}`,
      terms: [],
      contrasts: [],
      pitfalls: [],
      related: [],
      references: [],
    },
    provider: 'test-fixture',
    model: 'test-model',
    promptVersion: 1,
    createdAt,
  };
}

/** One answered row under an explicit pair, for the case that needs the same question under two of them. */
function answeredRowForPair(params: { id: string; question: string; to: string; createdAt: Date }) {
  return { ...answeredRow(params.id, params.question, params.createdAt), toLanguageCode: params.to };
}

/** The chain of layout files a route file sits inside, outermost first. */
function ancestorsOf(entries: readonly RouteConfigEntry[], file: string): string[] | null {
  for (const entry of entries) {
    if (entry.file === file) return [];
    const inner = ancestorsOf(entry.children ?? [], file);
    if (inner !== null) return [entry.file, ...inner];
  }
  return null;
}

/** One operator submission, with the account the layout would have put in context. */
async function submitModeration(params: {
  explanationId: string;
  intent: string;
  caller: AuthenticatedUser;
  reason?: string;
}) {
  const body = new FormData();
  body.set('intent', params.intent);
  body.set('explanationId', params.explanationId);
  // A text input always submits, empty or not, so the empty case sends one too.
  if (params.reason !== undefined) body.set('reason', params.reason);

  const context = new RouterContextProvider();
  context.set(userContext, params.caller);

  const request = new Request('https://kenning.altan.fyi/super/explanations', { method: 'POST', body });
  return operatorAction({
    request,
    url: new URL(request.url),
    params: {},
    pattern: '/super/explanations',
    context,
  });
}

/** The superadmin gate, run over one account. */
async function runSuperGate(caller: AuthenticatedUser | null): Promise<'admitted' | Response> {
  const request = new Request('https://kenning.altan.fyi/super/explanations');
  const context = new RouterContextProvider();
  context.set(userContext, caller);
  const middleware: MiddlewareFunction = superadminMiddleware;

  try {
    await middleware(
      { request, url: new URL(request.url), params: {}, pattern: '/super/explanations', context },
      async () => new Response(null),
    );
    return 'admitted';
  } catch (cause) {
    if (cause instanceof Response) return cause;
    throw cause;
  }
}

/**
 * Whether the operator's screen calls one question hidden right now.
 *
 * THE LANGUAGE IS NAMED RATHER THAN ASSUMED, because one of the cases below asks
 * the same question of two languages and the answers have to differ.
 */
async function isHidden(params: { question: string; to: string }): Promise<boolean> {
  const { entries } = await operatorLoader();
  return entries.some((entry) => entry.question === params.question && entry.to === params.to && entry.hidden);
}

before(async () => {
  if (!DB_HOST) return;
  await poolInitialized;

  ordinaryReader = await seedUser('reader', false);
  operator = await seedUser('operator', true);

  await db
    .insert(explanations)
    .values([
      answeredRow(REPORTED_ID, REPORTED_QUESTION, at(10)),
      answeredRow(HIDEABLE_ID, HIDEABLE_QUESTION, at(12)),
      answeredRow(EMPTY_REASON_ID, EMPTY_REASON_QUESTION, at(13)),
      // The same words, answered in two languages. Two cache keys, one question.
      answeredRow(PAIR_SPLIT_HIDDEN_ID, PAIR_SPLIT_QUESTION, at(14)),
      answeredRowForPair({ id: PAIR_SPLIT_VISIBLE_ID, question: PAIR_SPLIT_QUESTION, to: SECOND_TO, createdAt: at(15) }),
    ]);

  // Nothing writes this table any more. The rows from before are still on the screen.
  await db.insert(explanationReports).values({
    explanationId: REPORTED_ID,
    accountId: ordinaryReader.id,
    reason: 'the reason of a reader',
  });
});

after(async () => {
  if (DB_HOST) {
    // Every question this file writes carries its own run tag, so deleting by
    // question covers every pair it was hidden under.
    await db
      .delete(explanationModeration)
      .where(inArray(explanationModeration.questionNormalized, HIDDEN_QUESTIONS));
    await db.delete(explanations).where(inArray(explanations.id, EVERY_ID));
    const everyUserId = [ordinaryReader.id, operator.id].filter((id) => id !== 0);
    if (everyUserId.length > 0) await db.delete(users).where(inArray(users.id, everyUserId));
  }

  await poolInitialized;
  await closePool();
});

describe('hiding one question', () => {
  it(
    'hides a question through the operator action and puts it back',
    { skip: !DB_HOST ? 'DB_HOST not set' : false },
    async () => {
      const question = { question: HIDEABLE_QUESTION, to: TO };
      assert.equal(await isHidden(question), false, 'the fixture row is hidden to begin with');

      await submitModeration({ explanationId: HIDEABLE_ID, intent: 'hide', caller: operator });
      assert.equal(await isHidden(question), true);

      await submitModeration({ explanationId: HIDEABLE_ID, intent: 'unhide', caller: operator });
      assert.equal(await isHidden(question), false);
    },
  );

  it(
    'keeps a hidden question hidden when a newer answered row opens under it',
    { skip: !DB_HOST ? 'DB_HOST not set' : false },
    async () => {
      await submitModeration({ explanationId: HIDEABLE_ID, intent: 'hide', caller: operator });

      // The ledger is append only, so a second row is an ordinary thing to happen
      // to a hidden question.
      await db.insert(explanations).values(answeredRow(HIDEABLE_RETRY_ID, HIDEABLE_QUESTION, at(40)));

      const { entries } = await operatorLoader();
      const entry = entries.find(({ question }) => question === HIDEABLE_QUESTION);
      assert.equal(entry?.explanationId, HIDEABLE_RETRY_ID, 'the screen must show the newer row');
      assert.equal(entry.hidden, true, 'a newer answered row brought back a question that the operator had hidden');
    },
  );

  it(
    'leaves the same question alone under a second language pair',
    { skip: !DB_HOST ? 'DB_HOST not set' : false },
    async () => {
      await submitModeration({ explanationId: PAIR_SPLIT_HIDDEN_ID, intent: 'hide', caller: operator });

      assert.equal(await isHidden({ question: PAIR_SPLIT_QUESTION, to: TO }), true);
      assert.equal(
        await isHidden({ question: PAIR_SPLIT_QUESTION, to: SECOND_TO }),
        false,
        'the same words explained in another language are another answer, which the operator never decided about',
      );
    },
  );

  it(
    'records an empty hide reason as nothing at all',
    { skip: !DB_HOST ? 'DB_HOST not set' : false },
    async () => {
      await submitModeration({ explanationId: EMPTY_REASON_ID, intent: 'hide', caller: operator, reason: '   ' });

      const [row] = await db
        .select({ reason: explanationModeration.reason })
        .from(explanationModeration)
        .where(
          and(
            eq(explanationModeration.fromLanguageCode, FROM),
            eq(explanationModeration.toLanguageCode, TO),
            eq(explanationModeration.questionNormalized, EMPTY_REASON_QUESTION),
          ),
        );

      assert.ok(row !== undefined, 'the hide wrote no moderation row, so the column below was never written');
      assert.equal(
        row.reason,
        null,
        'an empty reason box was stored as an empty sentence. The queue then cannot tell an operator who wrote ' +
          'nothing apart from one who wrote nothing down.',
      );
    },
  );

  it(
    'shows the hidden question and its report count on the operator queue',
    { skip: !DB_HOST ? 'DB_HOST not set' : false },
    async () => {
      const { entries } = await operatorLoader();
      const hidden = entries.find((entry) => entry.question === HIDEABLE_QUESTION);
      const reported = entries.find((entry) => entry.explanationId === REPORTED_ID);

      assert.ok(hidden !== undefined, 'a hidden question is missing from the queue that exists to un-hide it');
      assert.equal(hidden.hidden, true);
      assert.ok(reported !== undefined, 'a reported question is missing from the queue');
      assert.equal(reported.reportCount, 1);
      assert.equal(reported.lastReportReason, 'the reason of a reader');
      assert.deepEqual(
        Object.keys(reported).toSorted(),
        ['down', 'explanationId', 'from', 'hidden', 'lastReportReason', 'question', 'reportCount', 'to', 'up'],
        "the operator's queue grew a column. It must never carry a reporter, an author or a profile name: " +
          'triaging a complaint must not also say who complained or who asked.',
      );
    },
  );
});

describe('the operator screen is gated', () => {
  it('sits under the superadmin layout and nothing else', { skip: !DB_HOST ? 'DB_HOST not set' : false }, () => {
    const ancestors = ancestorsOf(routes, 'routes/super/explanations.tsx');

    assert.ok(ancestors !== null, 'routes/super/explanations.tsx is not registered in app/routes.ts at all');
    assert.deepEqual(
      ancestors,
      ['routes/_doc.tsx', 'routes/_super.tsx'],
      `the moderation screen sits under ${ancestors?.join(' > ')}. Only \`_super\` carries the superadmin check.`,
    );
  });

  it('is checked against a gate that is actually live', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    assert.equal(
      await runSuperGate(operator),
      'admitted',
      'the superadmin gate refused a superadmin, so the case below would pass for the wrong reason',
    );

    const refusal = await runSuperGate(ordinaryReader);
    assert.ok(
      refusal instanceof Response,
      'an ordinary account reached the moderation screen. Only the owner may read what ' +
        'readers reported.',
    );
    assert.equal(refusal.status, 404);

    const anonymous = await runSuperGate(null);
    assert.ok(anonymous instanceof Response);
    assert.equal(anonymous.status, 404);
  });
});
