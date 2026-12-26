import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { defaultGloss, glossChoices, languageProfile } from '../../../app/components/settings/profile-model.ts';
import { listedPacks, sizeText } from '../../../app/components/settings/packs-model.ts';
import type { PackEntry } from '../../../app/lib/packs/manifest.ts';

function pack(id: string, kind: PackEntry['kind']): PackEntry {
  return { id, kind, version: '1', files: [], requires: [], resumable: false, licence: 'x', attribution: 'x' };
}

describe('settings models', () => {
  it('never offers the learned language as the language of meanings', () => {
    assert.equal(defaultGloss('de', 'de'), 'en');
    assert.equal(defaultGloss('en', 'en'), 'de');
    assert.equal(languageProfile([], 'tr', 'de').glossLang, 'de');
    assert.ok(!glossChoices('es').includes('es'));
  });

  it('leaves the model and its runtimes to the model slot', () => {
    const packs = [pack('mt', 'mt'), pack('lm', 'lm'), { ...pack('rt', 'engine'), runtime: 'wllama' as const }];
    assert.deepEqual(listedPacks({ manifestVersion: 1, generatedAt: '', packs }).map((entry) => entry.id), ['mt']);
  });

  it('never calls a small file zero megabytes', () => {
    assert.deepEqual(sizeText(10_000, 'en'), { key: 'common.mb', n: '1' });
    assert.deepEqual(sizeText(2_500_000_000, 'de'), { key: 'common.gb', n: '2,5' });
  });
});
