import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { choosePair } from '#app/components/check/choice';
import { allDirections, readerPair } from '#app/components/check/pairs';
import { firstPair, partnerLanguage } from '#app/lib/page/pair';
import type { ProfileRow } from '#app/lib/store/ports';
import { word } from '../practice/helpers';

describe('readerPair', () => {
  it('goes from the learned language into its meaning language', () => {
    const rows: ProfileRow[] = [{ id: 'me', kind: 'person', activeLang: 'tr', explainIn: 'de', lookupsIn: true }];

    assert.deepEqual(readerPair({ rows: { profiles: rows, items: [] }, uiLanguage: 'de', translator: { from: 'en', to: 'es' } }), { from: 'tr', to: 'de' });
  });

  it('takes the language the words were looked up in before one was set, as Practice does', () => {
    const profiles: ProfileRow[] = [{ id: 'me', kind: 'person', activeLang: 'tr', explainIn: 'en', lookupsIn: true }];
    const items = [word('ekmek', { glossLang: 'es' })];

    assert.deepEqual(readerPair({ rows: { profiles, items }, uiLanguage: 'en', translator: null }), { from: 'tr', to: 'es' });
  });

  it('takes the language that Practice runs when none was chosen', () => {
    const rows = { profiles: [], items: [word('ekmek')] };
    assert.deepEqual(readerPair({ rows, uiLanguage: 'en', translator: { from: 'de', to: 'es' } }), { from: 'tr', to: 'en' });
  });

  it('takes the pair of the translator when no language is learned', () => {
    const rows = { profiles: [], items: [] };
    assert.deepEqual(readerPair({ rows, uiLanguage: 'en', translator: { from: 'tr', to: 'es' } }), { from: 'tr', to: 'es' });
  });

  it('names a source when the translator is set to detect', () => {
    const rows = { profiles: [], items: [] };
    assert.deepEqual(readerPair({ rows, uiLanguage: 'en', translator: { from: 'detect', to: 'en' } }), { from: 'de', to: 'en' });
  });

  it('starts where the translator starts when nobody has set anything', () => {
    const rows = { profiles: [], items: [] };
    const { from, to } = firstPair('en');
    assert.deepEqual(readerPair({ rows, uiLanguage: 'en', translator: null }), { from: from === 'detect' ? partnerLanguage(to) : from, to });
  });

  it('lists all twelve directions once', () => {
    assert.equal(new Set(allDirections().map(({ from, to }) => `${from}-${to}`)).size, 12);
  });
});

describe('choosePair', () => {
  const unavailable = { state: 'unavailable' } as const;
  const ready = { state: 'ready' } as const;
  const missing = { state: 'needs-download', bytes: 500 } as const;

  it('prefers a ready browser translator', () => {
    const choice = choosePair({ browser: ready, bergamot: ready, hasBrowserApi: true });

    assert.equal(choice.translator, 'browser');
    assert.equal(choice.pack, 'here');
  });

  it('takes our pack while the browser has not loaded the pair', () => {
    const choice = choosePair({ browser: missing, bergamot: ready, hasBrowserApi: true });

    assert.deepEqual([choice.translator, choice.reason], ['bergamot', 'browser-not-loaded']);
  });

  it('says whether the browser has no translator or only not this pair', () => {
    const without = choosePair({ browser: unavailable, bergamot: missing, hasBrowserApi: false });
    const notThis = choosePair({ browser: unavailable, bergamot: missing, hasBrowserApi: true });

    assert.deepEqual([without.reason, without.packBytes], ['no-browser-translator', 500]);
    assert.equal(notThis.reason, 'no-browser-pair');
  });

  it('claims no translator when neither has one', () => {
    const choice = choosePair({ browser: unavailable, bergamot: unavailable, hasBrowserApi: true });

    assert.deepEqual([choice.translator, choice.reason, choice.pack], [null, 'nothing', 'unknown']);
  });
});
