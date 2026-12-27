/** The decisions of the model slots: what is offered, what is kept free, and what a size reads as. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createCanSecond } from '#app/components/model/gate-rules';
import { readConcepts } from '#app/components/model/lexicon';
import { modelBytes, shouldOffer } from '#app/components/model/model-pack';
import { gigabytes } from '#app/components/model/size-text';
import type { EngineStatus, LanguageModel } from '#app/lib/ai/contracts';
import type { PackEntry, PackManifest } from '#app/lib/packs/manifest';

function fakeModel(state: EngineStatus['state'] = 'ready'): LanguageModel {
  return {
    modelId: 'model@1',
    runtime: 'litert',
    status: async () => ({ state }),
    load: async () => {},
    generate: async () => ({ text: '', finish: 'stop', stats: { ttftMs: 0, tokens: 0, tps: 0 } }),
    unload: async () => {},
  };
}

function canSecondWith({ tier = 'c', state = 'ready' }: { tier?: 'a' | 'c'; state?: EngineStatus['state'] }) {
  return createCanSecond({ model: async () => fakeModel(state), capability: async () => ({ tier }) });
}

describe('a place for the second answer', () => {
  it('is kept when the pair and the model say yes, whatever our tests say', async () => {
    assert.equal(await canSecondWith({})('de', 'tr'), true);
  });

  it('is not kept for a pair, a tier or a model that cannot answer', async () => {
    assert.equal(await canSecondWith({})('de', 'en'), false);
    assert.equal(await canSecondWith({ tier: 'a' })('de', 'tr'), false);
    assert.equal(await canSecondWith({ state: 'needs-download' })('de', 'tr'), false);
  });
});

describe('the offer line', () => {
  const due = { hasOpenFeature: true, isOnDevice: false, translated: 5, offer: 'unseen' } as const;

  it('shows after five sentences', () => {
    assert.equal(shouldOffer(due), true);
    assert.equal(shouldOffer({ ...due, offer: undefined }), true);
    assert.equal(shouldOffer({ ...due, translated: 4 }), false);
    assert.equal(shouldOffer({ ...due, translated: undefined }), false);
  });

  it('never comes back after an answer, and never for a model that is here or has nothing to do', () => {
    assert.equal(shouldOffer({ ...due, offer: 'refused' }), false);
    assert.equal(shouldOffer({ ...due, offer: 'accepted' }), false);
    assert.equal(shouldOffer({ ...due, isOnDevice: true }), false);
    assert.equal(shouldOffer({ ...due, hasOpenFeature: false }), false);
  });
});

const pack = (id: string, bytes: number, requires: string[]): PackEntry => ({
  id,
  kind: 'lm',
  version: '1',
  files: [{ url: '/packs/' + id, bytes, sha256: '' }],
  requires,
  resumable: true,
  licence: '',
  attribution: '',
});

describe('sizes', () => {
  it('writes decimal gigabytes with two digits in the interface language', () => {
    assert.equal(gigabytes(4_220_000_000, 'en'), '4.22 GB');
    assert.equal(gigabytes(4_220_000_000, 'de'), '4,22 GB');
    assert.equal(gigabytes(2_000_000_000, 'en'), '2.00 GB');
  });

  it('counts the model pack with the engine it requires', () => {
    const manifest: PackManifest = {
      manifestVersion: 1,
      generatedAt: '',
      packs: [pack('lm-gemma-4-e4b-web', 100, ['engine-litert']), pack('engine-litert', 7, []), pack('other', 1, [])],
    };
    assert.equal(modelBytes(manifest, 'litert'), 107);
    assert.equal(modelBytes(manifest, 'wllama'), null);
  });
});

describe('the word list', () => {
  it('is null while it is not on the device', async () => {
    const packs = { listed: async () => null, installed: async () => null };
    assert.equal(await readConcepts({ packs, read: async () => new ArrayBuffer(0) }), null);
  });
});
