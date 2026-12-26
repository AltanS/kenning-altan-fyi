/** The course of this repository against the checks that need no other program. `content check` runs the rest. */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { messages, NO_TOOLS } from './harness.ts';
import { loadCorpus } from '../../../scripts/content/load.ts';
import { runChecks } from '../../../scripts/content/run.ts';

describe('the content of the app', () => {
  for (const part of ['course', 'scenes', 'phrases']) {
    it(`gives every key and every named mistake what its author wrote: ${part}`, async () => {
      const { outcomes } = await runChecks(loadCorpus(join(import.meta.dirname, '../../../content', part)), NO_TOOLS);
      assert.deepEqual(messages(outcomes, 'schema'), []);
      assert.deepEqual(messages(outcomes, 'keys'), []);
    });
  }
});
