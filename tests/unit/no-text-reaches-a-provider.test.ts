/**
 * Our server sends no text to a language model. It has no client for one, and no queue that could wait for one.
 *
 * The privacy page says so. A learner can bring an account of their own, and then the browser asks the model
 * itself, see `app/lib/ai`. So this reads what the server and the command line can load, and what is installed.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { z } from 'zod';

import { chainTo, modulesFrom } from './shell/module-graph';
import { servedRoutes, readAppFile, serverExportsOf } from './shell/route-tree';

/** A client of a model, or a queue whose jobs could call one. */
const CLIENT_PACKAGE = /^(?:@sprqvntrs\/(?:llm|workflows)|openai|@anthropic-ai\/.*|@google\/.*|@openrouter\/.*|@ai-sdk\/.*|ai|pg-boss|bullmq)(?:\/|$)/;

/** What Node runs: the server, the command line, and each route that has a half on the server. */
const starts = [
  'server.ts',
  'cli/main.ts',
  'app/entry.server.tsx',
  'drizzle/migrate.ts',
  ...servedRoutes()
    .filter(({ file }) => serverExportsOf(readAppFile(file)).length > 0)
    .map(({ file }) => `app/${file}`),
];

describe('what the server can load', () => {
  it('is found by the walk, so an empty result means something', () => {
    assert.ok(starts.length > 25, `only ${starts.length} files to start from`);
    assert.ok(modulesFrom('server.ts').has('drizzle/db.ts'));
    assert.ok(modulesFrom('app/routes/api.v2.sync.push.ts').has('drizzle-orm'));
  });

  it('is no client of a language model, and no queue', () => {
    const chains = starts.flatMap((start) => {
      const found = modulesFrom(start);
      return [...found.keys()].filter((name) => CLIENT_PACKAGE.test(name)).map((name) => chainTo(name, found));
    });
    assert.deepEqual(chains, []);
  });

  it('is not installed either', () => {
    const packages = z.object({ dependencies: z.record(z.string(), z.string()), devDependencies: z.record(z.string(), z.string()) });
    const { dependencies, devDependencies } = packages.parse(JSON.parse(readFileSync('package.json', 'utf8')));
    assert.deepEqual(Object.keys({ ...dependencies, ...devDependencies }).filter((name) => CLIENT_PACKAGE.test(name)), []);
  });
});
