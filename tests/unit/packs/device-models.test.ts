/** The table of model files against what is really published, and what follows from it for one device. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { canRun, DEVICE_MODELS, DEVICE_RULES, fileOf, modelIdOf, offersFor, windowFor } from '#app/lib/ai/lm/device-models';
import { deviceModelName } from '#app/lib/ai/model/names';
import { rowOf } from '#app/lib/ai/tutor/ask-table';
import pins from '../../../scripts/packs/pins.json';
import { pinsSchema } from '../../../scripts/packs/build';

const { packs } = pinsSchema.parse(pins);

describe('the table of model files', () => {
  for (const file of DEVICE_MODELS) {
    it(`has ${file.packId} as it is pinned`, () => {
      const pack = packs.find(({ id }) => id === file.packId);
      const [pinned] = pack?.files ?? [];
      assert.deepEqual([pack?.kind, pack?.runtime, pack?.requires], ['lm', file.runtime, [file.enginePackId]]);
      assert.deepEqual([pinned?.source, pinned?.sha256, pinned?.bytes], [file.file, file.sha256, file.bytes]);
    });
  }

  it('offers no file without a hash, and none twice', () => {
    for (const { sha256, standing } of DEVICE_MODELS) assert.ok(sha256 !== null || (standing !== 'current' && standing !== 'try'));
    assert.equal(new Set(DEVICE_MODELS.map(({ packId }) => packId)).size, DEVICE_MODELS.length);
  });

  it('names a follower for every retired file', () => {
    for (const { next } of DEVICE_MODELS.filter(({ standing }) => standing === 'retired')) assert.ok(DEVICE_MODELS.some(({ packId, standing }) => packId === next && standing === 'current'));
  });

  it('gives each file the family and the class that the tutor finds by its id', () => {
    for (const file of DEVICE_MODELS) {
      const id = modelIdOf(file) ?? '';
      const { family, cls } = rowOf(id, 'device');
      assert.deepEqual([family, cls], [file.family, file.cls]);
      assert.equal(fileOf(id), file);
      assert.ok(deviceModelName(family) !== '');
    }
    assert.equal(fileOf('gemma-4-E4B-it-web@00000000'), null);
  });

  it('offers the file first that our tests ran on', () => {
    const memoryGB = 16;
    assert.equal(offersFor({ tier: 'c', memoryGB })[0]?.packId, 'lm-gemma-4-e4b-gpu');
    assert.equal(offersFor({ tier: 'd', memoryGB })[0]?.packId, 'lm-gemma-4-e4b-gguf');
  });
});

describe('a file on a device', () => {
  it('runs where its engine finds what it needs', () => {
    assert.equal(canRun({ runtime: 'litert' }, { webgpu: true, isolated: false }), true);
    assert.equal(canRun({ runtime: 'litert' }, { webgpu: false, isolated: true }), false);
    assert.equal(canRun({ runtime: 'wllama' }, { webgpu: false, isolated: true }), true);
    assert.equal(canRun({ runtime: 'wllama' }, { webgpu: true, isolated: false }), false);
  });

  it('is opened with the short window, and with all it carries for more than that', () => {
    const { shortTokens } = DEVICE_RULES;
    assert.deepEqual([windowFor(500, 32_768), windowFor(shortTokens, 32_768), windowFor(shortTokens + 1, 32_768)], [shortTokens, shortTokens, 32_768]);
    assert.equal(windowFor(9000, shortTokens), shortTokens);
  });
});
