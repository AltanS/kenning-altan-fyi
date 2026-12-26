/**
 * No push may ever hide a row from a device that keeps pulling.
 *
 * THE FAULT THIS GUARDS AGAINST loses data in silence: a row is on the server,
 * every device believes it is up to date, and one of them never gets it. It
 * happens when row 2 becomes visible before row 1. So these cases talk to the
 * model with many real connections at once.
 */
import { DB_HOST, listRow, newReader } from './harness';

import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { describe, it } from 'node:test';

import { pullRows, pushRows, type PullOutcome } from '../../../app/models/sync-rows.server';
import { getRawDb } from '../../../drizzle/db';

const PAGE = { limit: 500, maxBytes: 1_048_576 };

/** The page, or a failure of the case when the server asked to start again. */
function pageOf(outcome: PullOutcome) {
  if (outcome.state !== 'page') throw new Error('the server asked the reader to start again');
  return outcome.page;
}

describe('the order of the rows of one account', () => {
  it(
    'gives a constant reader every row of 40 parallel pushes, once and in order',
    { skip: !DB_HOST ? 'needs a live Postgres: PG_URL' : false },
    async () => {
      const { userId } = await newReader();
      const db = getRawDb();
      const seen: { id: string; seq: number }[] = [];
      let cursor = 0;
      let epoch: string | null = null;
      let pushing = true;

      /** Pulls until a pull that STARTED after the last push had ended finds nothing more. */
      async function follow(): Promise<number> {
        let pulls = 0;
        for (let idle = false; !idle; pulls += 1) {
          const wasPushing = pushing;
          const page = pageOf(await pullRows(db, { userId, since: cursor, epoch, ...PAGE }));
          seen.push(...page.rows.map(({ id, seq }) => ({ id, seq })));
          ({ cursor, epoch } = page);
          idle = !wasPushing && page.rows.length === 0;
        }
        return pulls;
      }

      const following = follow();
      await Promise.all(
        Array.from({ length: 40 }, (_, push) =>
          pushRows(db, {
            userId,
            epoch: null,
            rows: Array.from({ length: 25 }, (__, row) => listRow(`push ${push} row ${row}`)),
          }),
        ),
      );
      pushing = false;
      const pulls = await following;

      assert.equal(seen.length, 1000);
      assert.equal(new Set(seen.map(({ id }) => id)).size, 1000);
      assert.deepEqual(seen.map(({ seq }) => seq), Array.from({ length: 1000 }, (_, index) => index + 1));
      assert.ok(pulls > 2, `the reader has to read while the pushes run, it pulled ${pulls} times`);
    },
  );

  it(
    'lets a second push wait for the first, while a pull answers at once and shows nothing half done',
    { skip: !DB_HOST ? 'needs a live Postgres: PG_URL' : false },
    async () => {
      const { userId } = await newReader();
      const db = getRawDb();
      const start = await pushRows(db, { userId, epoch: null, rows: [listRow('zero')] });
      if (start.state !== 'applied') throw new Error('the first push must be applied');

      const signals = new EventEmitter();
      const written = once(signals, 'written');
      const mayCommit = once(signals, 'commit');
      const first = db.transaction(async (tx) => {
        await pushRows(tx, { userId, epoch: null, rows: [listRow('first')] });
        signals.emit('written');
        await mayCommit;
      });
      await written;

      const second = pushRows(db, { userId, epoch: null, rows: [listRow('second')] });
      const page = pageOf(await pullRows(db, { userId, since: 1, epoch: start.epoch, ...PAGE }));
      assert.deepEqual(page.rows, []);
      assert.equal(page.cursor, 1);
      assert.equal(await Promise.race([second.then(() => 'done'), sleep(300, 'waiting')]), 'waiting');

      signals.emit('commit');
      await first;
      const outcome = await second;
      assert.equal(outcome.state === 'applied' && outcome.before, 2);
      const both = pageOf(await pullRows(db, { userId, since: 1, epoch: start.epoch, ...PAGE }));
      assert.deepEqual(both.rows.map(({ id }) => id), ['first', 'second']);
    },
  );

  it(
    'does not let the push of one account wait for another account',
    { skip: !DB_HOST ? 'needs a live Postgres: PG_URL' : false },
    async () => {
      const [one, other] = await Promise.all([newReader(), newReader()]);
      const db = getRawDb();
      await db.transaction(async (tx) => {
        await pushRows(tx, { userId: one.userId, epoch: null, rows: [listRow('held')] });
        const outcome = await pushRows(db, { userId: other.userId, epoch: null, rows: [listRow('free')] });
        assert.equal(outcome.state, 'applied');
      });
    },
  );
});
