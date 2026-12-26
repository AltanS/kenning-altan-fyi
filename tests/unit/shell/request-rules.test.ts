/**
 * The rules of the server that hold for many addresses.
 *
 * The first one is about a reader's data. A tab of the old build saves a word a
 * moment AFTER it has asked for route data. A reload hint that comes at once
 * ends the tab before the save, and the word is gone.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express, { type Express } from 'express';

import { ISOLATION_HEADER } from '#app/lib/shell/contract';
import {
  dropTrailingSlash,
  guideOldTabs,
  isolate,
  logWithoutQuery,
  OLD_TAB_HOLD_MS,
} from '#app/lib/shell/request-rules.server';
import { listening } from './listen';

/** The slowest save of the old build seen in Chrome took under a tenth of this. */
const TIME_FOR_A_SAVE_MS = 1000;

/** After this the old service worker reports the network as down. */
const OLD_WORKER_LIMIT_MS = 3000;

function appWithRules(): Express {
  const app = express();
  app.use(isolate);
  app.use(dropTrailingSlash);
  app.use(guideOldTabs);
  app.use((_req, res) => {
    res.send('page');
  });
  return app;
}

describe('the reload hint for a tab of the old build', () => {
  it('gives the old build time to save before it ends the tab', async () => {
    await listening(appWithRules(), async (origin) => {
      const startedAt = Date.now();
      const answer = await fetch(`${origin}/lists.data?_routes=root`);
      const waitedMs = Date.now() - startedAt;

      assert.equal(answer.status, 204);
      assert.equal(answer.headers.get('X-Remix-Redirect'), '/lists');
      assert.equal(answer.headers.get('X-Remix-Status'), '302');
      assert.equal(answer.headers.get('X-Remix-Reload-Document'), 'true');
      assert.ok(waitedMs >= TIME_FOR_A_SAVE_MS, `the hint came after ${waitedMs} ms`);
    });
  });

  it('comes before the old service worker gives up', () => {
    assert.ok(OLD_TAB_HOLD_MS < OLD_WORKER_LIMIT_MS);
  });

  it('does not slow down any other request', async () => {
    await listening(appWithRules(), async (origin) => {
      const startedAt = Date.now();
      const answer = await fetch(`${origin}/account.data?_routes=routes%2Faccount`);

      assert.equal(await answer.text(), 'page');
      assert.ok(Date.now() - startedAt < TIME_FOR_A_SAVE_MS);
    });
  });
});

describe('the isolation header', () => {
  it('is on a page, on a redirect and on the hint', async () => {
    await listening(appWithRules(), async (origin) => {
      const paths = ['/lists', '/lists/', '/lists.data'];
      const answers = await Promise.all(paths.map((path) => fetch(origin + path, { redirect: 'manual' })));

      assert.deepEqual(
        answers.map((answer) => [answer.status, answer.headers.get(ISOLATION_HEADER.name)]),
        [
          [200, ISOLATION_HEADER.value],
          [301, ISOLATION_HEADER.value],
          [204, ISOLATION_HEADER.value],
        ],
      );
    });
  });
});

describe('the log', () => {
  it('sees the path and never the query, and the page still sees both', async () => {
    const logged: string[] = [];
    const app = express();
    app.use(
      logWithoutQuery((req, _res, next) => {
        logged.push(`${req.method} ${req.originalUrl} ${req.url}`);
        next();
      }),
    );
    app.use((req, res) => {
      res.send(req.originalUrl);
    });

    await listening(app, async (origin) => {
      const answer = await fetch(`${origin}/verify-email?token=zqxmarker`);
      assert.equal(await answer.text(), '/verify-email?token=zqxmarker');
    });
    assert.deepEqual(logged, ['GET /verify-email /verify-email']);
  });
});
