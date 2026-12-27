/**
 * One course on its whole way through this device: written by one model, read by another at another place, taken by the
 * rules of the server, and named with both writers on the pages. The integration test beside it shares it for real.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ownCourseSchema } from '#app/lib/own-course/format';
import { createRun, type MakerModels } from '#app/lib/own-course/run';
import { shownWriter } from '#app/lib/own-course/writers';
import { judgeCourse } from '#app/lib/shared-courses/judge.server';
import { DEVICE_ONLY, DEVICE_READS, fakePorts, HAPPY, MODELS, newState } from './fixtures';

async function written(models: MakerModels) {
  const course = await createRun(newState({ models }), fakePorts(HAPPY).ports).make();
  // As it travels: a file, a request, a row.
  const travelled = JSON.parse(JSON.stringify(course));
  const judged = await judgeCourse(travelled);
  assert.ok(judged.ok, judged.ok ? '' : JSON.stringify(judged.faults));
  const { madeBy } = ownCourseSchema.parse(travelled);
  return [madeBy.advanced, ...(madeBy.fast === null ? [] : [madeBy.fast])].map(shownWriter);
}

describe('a course that two models wrote', () => {
  it('is taken by the server, and names both with their company', async () => {
    assert.deepEqual(await written(MODELS), [
      { place: 'provider', model: 'Claude Sonnet 5.6', provider: 'Anthropic' },
      { place: 'provider', model: 'Gemini 3.8 Flash', provider: 'OpenRouter' },
    ]);
  });

  it('says of a model on a device where it ran', async () => {
    const [writer, reader] = await written(DEVICE_READS);

    assert.deepEqual([writer?.place, reader?.place], ['provider', 'device']);
    assert.deepEqual((await written(DEVICE_ONLY)).map(({ place }) => place), ['device', 'device']);
  });
});
