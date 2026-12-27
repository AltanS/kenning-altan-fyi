import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { learnerSetup } from '../../../app/components/practice/learner/learner-setup.ts';
import { glossChoices, languageProfile, readerProfile } from '../../../app/components/settings/profile-model.ts';
import { arrangePacks, listedPacks, sizeText, usualRows } from '../../../app/components/settings/packs-model.ts';
import type { Lang } from '../../../app/lib/lang.ts';
import type { PackEntry, PackState } from '../../../app/lib/packs/manifest.ts';
import type { LanguageProfile, PersonProfile, ProfileRow } from '../../../app/lib/store/ports.ts';
import { NOW, word } from '../practice/helpers.ts';

function pack(id: string, kind: PackEntry['kind']): PackEntry {
  return { id, kind, version: '1', files: [], requires: [], resumable: false, licence: 'x', attribution: 'x' };
}

describe('settings models', () => {
  it('never offers the learned language as the language of meanings', () => {
    const nothing = { profiles: [], items: [] };
    assert.equal(languageProfile({ ...nothing, lang: 'de', uiLanguage: 'de' }).glossLang, 'en');
    assert.equal(languageProfile({ ...nothing, lang: 'en', uiLanguage: 'en' }).glossLang, 'de');
    assert.equal(languageProfile({ ...nothing, lang: 'tr', uiLanguage: 'de' }).glossLang, 'de');
    assert.ok(!glossChoices('es').includes('es'));
  });

  it('shows the meaning language that Practice reads in, before and after the reader set one', () => {
    const items = [word('ekmek', { glossLang: 'es' }), word('su', { glossLang: 'es' }), word('yol', { glossLang: 'de' })];
    const inTurkish: PersonProfile = { id: 'me', kind: 'person', activeLang: 'tr', explainIn: 'en', lookupsIn: true };
    const set: LanguageProfile = { id: 'tr', kind: 'language', glossLang: 'de', size: 'long', source: 'own', startUnit: null };
    const shown = (profiles: ProfileRow[]) => {
      const input = { profiles, items, uiLanguage: 'en' };
      const { glossLang } = languageProfile({ ...input, lang: 'tr' });
      assert.equal(glossLang, learnerSetup(input).glossLang);
      return glossLang;
    };
    assert.equal(shown([inTurkish]), 'es');
    assert.equal(shown([inTurkish, set]), 'de');
  });

  it('shows the language that Practice runs, also when nobody has chosen one', () => {
    const items = [word('ekmek'), { ...word('Haus', { lastLookupAt: NOW }), id: 'de:Haus', lang: 'de' as const }];
    const chosen: PersonProfile = { id: 'me', kind: 'person', activeLang: 'tr', explainIn: 'en', lookupsIn: true };
    for (const [profiles, lang] of [[[], 'de'], [[{ ...chosen, activeLang: null }], 'de'], [[chosen], 'tr']] as const) {
      const input = { profiles, items, uiLanguage: 'en' as const };
      const shown = readerProfile(input);
      assert.equal(shown.lang, lang);
      assert.equal(shown.lang, learnerSetup(input).lang);
      assert.equal(shown.profile?.id, lang);
    }
    assert.equal(readerProfile({ profiles: [], items: [], uiLanguage: 'en' }).lang, null);
  });

  it('writes no language that the reader did not choose, when another switch is used', () => {
    assert.equal(readerProfile({ profiles: [], items: [word('ekmek')], uiLanguage: 'en' }).person.activeLang, null);
  });

  it('leaves the model and its runtimes to the AI section', () => {
    const packs = [pack('mt', 'mt'), pack('lm', 'lm'), { ...pack('rt', 'engine'), runtime: 'wllama' as const }];
    assert.deepEqual(listedPacks({ manifestVersion: 1, generatedAt: '', packs }).map((entry) => entry.id), ['mt']);
  });

  it('never calls a small file zero megabytes', () => {
    assert.deepEqual(sizeText(10_000, 'en'), { key: 'common.mb', n: '1' });
    assert.deepEqual(sizeText(2_500_000_000, 'de'), { key: 'common.gb', n: '2,5' });
  });
});

function ids(list: { pack: PackEntry }[]): string[] {
  return list.map((row) => row.pack.id);
}

describe('the room that is kept for the list of packs', () => {
  const others = ['de', 'tr', 'es'] as const;
  const translation = (from: Lang, to: Lang): PackEntry => ({ ...pack(`${from}-${to}`, 'mt'), pair: { from, to } });
  const ofLanguage = (kind: PackEntry['kind'], lang: Lang): PackEntry => ({ ...pack(`${kind}-${lang}`, kind), lang });
  const full = [
    pack('engine', 'engine'),
    pack('words', 'lexicon'),
    ...others.flatMap((lang) => [translation(lang, 'en'), translation('en', lang)]),
    ...(['en', ...others] as const).flatMap((lang) => [ofLanguage('course', lang), ofLanguage('sentences', lang)]),
  ];

  it('is as long as the list that arrives, for every reader', () => {
    const rows = full.map((entry) => ({ pack: entry, state: { state: 'absent' } as const }));
    for (const learning of [null, 'en', ...others] as const) {
      for (const own of ['en', ...others] as const) {
        if (own === learning) continue;
        const reader = { learning, own };
        assert.equal(usualRows(reader), arrangePacks(rows, reader).main.length, `${learning} ${own}`);
      }
    }
  });
});

describe('the order of the packs', () => {
  const mt = (from: Lang, to: Lang, state: PackState = { state: 'absent' }) => ({ pack: { ...pack(`${from}-${to}`, 'mt'), pair: { from, to } }, state });
  const rows = [
    { pack: pack('engine', 'engine'), state: { state: 'absent' } as const },
    mt('en', 'es'),
    mt('de', 'tr'),
    mt('tr', 'de'),
    mt('es', 'en', { state: 'ready', version: '1' }),
  ];

  it('puts the reader\'s pairs first, the learned language leading, and the other languages behind', () => {
    const { main, more } = arrangePacks(rows, { learning: 'tr', own: 'de' });
    assert.deepEqual(ids(main), ['tr-de', 'de-tr', 'engine', 'es-en']);
    assert.deepEqual(ids(more), ['en-es']);
  });

  it('offers the pairs of the app language while nothing is learned', () => {
    assert.deepEqual(ids(arrangePacks(rows, { learning: null, own: 'de' }).more), ['en-es']);
  });
});
