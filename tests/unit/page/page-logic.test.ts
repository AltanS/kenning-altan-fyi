import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';

import { createLexicon, type Lexicon } from '#app/lib/dictionary/lexicon';
import type { Lang } from '#app/lib/lang';
import { byDay, dayName, dayText, newestDays, otherDays } from '#app/lib/page/days';
import { directionOf, firstPair, studiedSide, swapped, withFrom, withTo } from '#app/lib/page/pair';
import { arrivingLexicon, readPatiently } from '#app/lib/page/read-patiently';
import { readRequest, shownCost, startsDownload } from '#app/lib/page/request';
import type { DetectText } from '#app/lib/page/services';
import { addressesPerson } from '#app/lib/page/register';
import { megabytes, percent } from '#app/lib/page/sizes';
import { slotLabel } from '#app/lib/page/slot-label';
import { matchesEntry } from '#app/lib/page/entry-text';
import { rulesInLine } from '#app/lib/page/rules-in-line';
import { isSingleWord, lineTokens, nextWord } from '#app/lib/page/tokens';
import { waitWords } from '#app/lib/page/wait-words';
import { metaTitle } from '#app/i18n/meta-title';
import { COURSE_UNITS, fakeDetect, LEXICON, PHRASEBOOK } from './fixtures';

const lexicon = createLexicon(LEXICON);

function arrivesAfter(ms: number): Promise<Lexicon> {
  return new Promise((resolve) => setTimeout(() => resolve(createLexicon(PHRASEBOOK)), ms));
}

const never = (): Promise<null> => new Promise(() => undefined);

/** What the page knows `ms` after the tap. The clock is moved, so a version that waits for ever fails and does not hang. */
async function knownAfter(ms: number, readLexicon: () => Promise<Lexicon | null>, isReady: boolean) {
  const asked = { text: 'How are you?', pair: { from: 'en', to: 'tr' }, ui: 'en', detect: fakeDetect } as const;
  const answers: string[] = [];
  void readPatiently({ ...asked, readLexicon, isEngineReady: async () => isReady }).then(({ needsEngine }) =>
    answers.push(needsEngine ? 'engine' : 'phrasebook'),
  );
  for (let at = 0; at < ms; at += 250) {
    mock.timers.tick(250);
    await new Promise((resolve) => setImmediate(resolve));
  }
  return answers[0] ?? 'waits';
}

function says(lang: Lang): DetectText {
  return () => ({ lang, sure: true });
}

describe('the words of a line', () => {
  it('keeps the marks around a word out of the word', () => {
    assert.deepEqual(
      lineTokens('¿Nos trae la cuenta, por favor?').map(({ before, word, after }) => before + '|' + word + '|' + after),
      ['¿|Nos|', '|trae|', '|la|', '|cuenta|,', '|por|', '|favor|?'],
    );
  });

  it('keeps an apostrophe and a hyphen inside a word, and gives a lone dash no word', () => {
    assert.deepEqual(
      lineTokens("Ankara'ya - U-Bahn").map((token) => token.word),
      ["Ankara'ya", '', 'U-Bahn'],
    );
  });

  it('tells a word from a sentence', () => {
    assert.equal(isSingleWord(' Schloss! '), true);
    assert.equal(isSingleWord('das Schloss'), false);
    assert.equal(isSingleWord('?'), false);
  });
});

describe('the keys inside a line', () => {
  it('move from word to word and stop at both ends', () => {
    assert.equal(nextWord('ArrowRight', { at: 1, count: 3 }), 2);
    assert.equal(nextWord('ArrowRight', { at: 2, count: 3 }), 2);
    assert.equal(nextWord('ArrowLeft', { at: 0, count: 3 }), 0);
    assert.equal(nextWord('Home', { at: 2, count: 3 }), 0);
    assert.equal(nextWord('End', { at: 0, count: 3 }), 2);
    assert.equal(nextWord('a', { at: 0, count: 3 }), null);
  });
});

describe('what the word list knows of a sentence', () => {
  it('names the rule of a form, and none for a form that can be two things', () => {
    const rules = (text: string) =>
      rulesInLine({ text, lang: 'tr', lexicon, units: COURSE_UNITS }).map((unit) => unit.id);
    assert.deepEqual(rules('Hesabı alabilir miyim?'), ['tr.a1.04']);
    assert.deepEqual(rules('Hesabı durağa'), ['tr.a1.04', 'tr.a1.05']);
    assert.deepEqual(rules('Anahtarı nerede?'), []);
  });

  it('answers the words it has while the engine is on its way', () => {
    const words = waitWords(lexicon, {
      text: 'Die Rechnung, bitte. Bitte!',
      from: 'de',
      to: 'tr',
      kind: 'sentence',
      written: null,
      needsEngine: true,
    });
    assert.deepEqual(
      words.map(({ word, answer }) => [word, answer]),
      [
        ['Rechnung', 'hesap'],
        ['bitte', 'lütfen'],
      ],
    );
  });
});

describe('finding on the pages', () => {
  const entry = { query: 'Işık', from: 'tr', to: 'de', translation: 'Licht' } as const;

  it('looks in both texts, each by the letters of its language', () => {
    const finds = (search: string): boolean => matchesEntry(entry, { search, note: null });
    assert.deepEqual([finds('ışı'), finds('LICHT'), finds('isi'), finds('  ')], [true, true, false, true]);
  });

  it('finds an answer of the own dictionary file too', () => {
    const own = { ...entry, translation: null, local: { translationSnapshot: 'Helligkeit' } };
    assert.equal(matchesEntry(own, { search: 'hell', note: null }), true);
  });
});

describe('the pair of languages', () => {
  it('starts with the language of the interface, into Turkish', () => {
    assert.deepEqual(firstPair('de'), { from: 'de', to: 'tr' });
  });

  it('never shows one language on both sides', () => {
    assert.deepEqual(withFrom({ from: 'de', to: 'tr' }, 'tr'), { from: 'tr', to: 'de' });
    assert.deepEqual(withFrom({ from: 'detect', to: 'de' }, 'de'), { from: 'de', to: 'en' });
    assert.deepEqual(withTo({ from: 'en', to: 'tr' }, 'en'), { from: 'tr', to: 'en' });
  });

  it('swaps with the language that was detected', () => {
    assert.deepEqual(swapped({ from: 'detect', to: 'tr' }, 'de', 'en'), { from: 'tr', to: 'de' });
    assert.deepEqual(swapped({ from: 'detect', to: 'tr' }, null, 'en'), { from: 'tr', to: 'en' });
  });

  it('turns round when the text is in the target language already', () => {
    assert.deepEqual(directionOf({ from: 'detect', to: 'tr' }, 'tr', 'de'), { from: 'tr', to: 'de' });
    assert.deepEqual(directionOf({ from: 'detect', to: 'en' }, 'en', 'en'), { from: 'en', to: 'de' });
  });

  it('puts the words to tap on the side the reader studies', () => {
    assert.equal(studiedSide({ from: 'en', to: 'tr' }, { active: null, ui: 'en' }), 'tr');
    assert.equal(studiedSide({ from: 'tr', to: 'en' }, { active: null, ui: 'en' }), 'tr');
    assert.equal(studiedSide({ from: 'de', to: 'tr' }, { active: 'de', ui: 'en' }), 'de');
    assert.equal(studiedSide({ from: 'de', to: 'en' }, { active: 'de', ui: 'de' }), 'de');
  });
});

describe('what the reader asked for', () => {
  const read = (text: string, from: 'detect' | 'en' | 'de' | 'tr' = 'detect') =>
    readRequest({ text, pair: { from, to: 'tr' }, ui: 'en', lexicon, detect: fakeDetect });

  it('needs no engine for a word of the list, and none for one of its phrases or forms', () => {
    assert.deepEqual(read('Schloss', 'de'), {
      text: 'Schloss',
      from: 'de',
      to: 'tr',
      kind: 'word',
      written: null,
      needsEngine: false,
    });
    assert.equal(read('Guten Morgen', 'de').kind, 'word');
    assert.equal(read('hesabı', 'tr').needsEngine, false);
  });

  it('needs the engine for a sentence and for a word outside the list', () => {
    assert.equal(read('Where is the stop?', 'en').needsEngine, true);
    assert.deepEqual(read('Regenschirm', 'de'), {
      text: 'Regenschirm',
      from: 'de',
      to: 'tr',
      kind: 'word',
      written: null,
      needsEngine: true,
    });
  });

  describe('when the sentence is in the phrasebook', () => {
    const book = createLexicon(PHRASEBOOK);
    const ask = (text: string, from: 'detect' | 'en' | 'de' | 'tr' = 'detect', to: 'tr' | 'es' | 'en' = 'tr') =>
      readRequest({ text, pair: { from, to }, ui: 'en', lexicon: book, detect: fakeDetect });
    const texts = (...asked: Parameters<typeof ask>) => ask(...asked).written?.map((line) => line.text) ?? null;

    it('needs no engine, whatever the capitals and the marks, shown or only known', () => {
      assert.equal(ask('could i have the bill please', 'en').needsEngine, false);
      assert.deepEqual(texts('could i have the bill please', 'en'), ['Hesabı alabilir miyim?']);
      assert.deepEqual(texts('The bill, please', 'en'), ['Hesabı alabilir miyim?']);
      assert.deepEqual(texts('Koennte ich bitte die Rechnung haben?', 'de'), ['Hesabı alabilir miyim?']);
    });

    it('finds a sentence without its accents, umlauts and Turkish letters, and in capitals', () => {
      assert.deepEqual(texts('hesabi alabilir miyim', 'tr', 'en'), ['Could I have the bill, please?']);
      assert.deepEqual(texts('HESABI ALABILIR MIYIM', 'tr', 'en'), ['Could I have the bill, please?']);
      assert.deepEqual(texts('Konnte ich bitte die Rechnung haben', 'de'), ['Hesabı alabilir miyim?']);
      assert.deepEqual(texts('gec kalacağim', 'tr', 'en'), ["I'm going to be late."]);
    });

    it('does not take another mark for a missing one: "llegó" is not "llego"', () => {
      const from = (text: string) =>
        readRequest({ text, pair: { from: 'es', to: 'tr' }, ui: 'en', lexicon: book, detect: fakeDetect }).written;
      assert.notEqual(from('Llego tarde'), null);
      assert.equal(from('Llegó tarde'), null);
    });

    it('leaves a text to the word list when that has it too, because its card has more', () => {
      const { kind, written, needsEngine } = ask('Guten Morgen!', 'de');
      assert.deepEqual({ kind, written, needsEngine }, { kind: 'word', written: null, needsEngine: false });
    });

    it('is a sentence, also when it is one word', () => {
      assert.equal(ask('Nein', 'de').kind, 'sentence');
    });

    it('puts the informal text first', () => {
      assert.deepEqual(ask('How are you?', 'en').written, [
        { text: 'Nasılsın?', register: 'informal' },
        { text: 'Nasılsınız?', register: 'formal' },
      ]);
    });

    it('matches the whole text in the source language and nothing else', () => {
      assert.equal(texts('Could I have the bill, please? How are you?', 'en'), null);
      assert.equal(texts('Could I have the bill', 'en'), null);
      assert.equal(texts('How are you?', 'de'), null);
      assert.equal(ask('?').written, null);
    });

    it('names the language itself when only one has the phrase, and lets the detector choose between two', () => {
      const source = (text: string, detect: DetectText) =>
        readRequest({ text, pair: { from: 'detect', to: 'tr' }, ui: 'en', lexicon: book, detect }).from;
      assert.equal(source('How are you?', says('de')), 'en');
      assert.equal(source('No', says('es')), 'es');
      assert.equal(source('No', says('de')), 'en');
      assert.equal(source('Where is the stop?', says('de')), 'de');
      assert.equal(source('gec kalacagim', says('de')), 'tr');
    });
  });

  describe('a tap before the word list is here', () => {
    beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }));
    afterEach(() => mock.timers.reset());

    it('waits for the list when the other way is a download', async () => {
      assert.equal(await knownAfter(4000, () => arrivesAfter(5000), false), 'waits');
      assert.equal(await knownAfter(6000, () => arrivesAfter(5000), false), 'phrasebook');
    });

    it('does not wait for ever, because a download can hang', async () => {
      assert.equal(await knownAfter(9000, never, false), 'engine');
    });

    it('waits only a moment when the engine is on the device', async () => {
      assert.equal(await knownAfter(1250, () => arrivesAfter(1000), true), 'phrasebook');
      assert.equal(await knownAfter(2000, never, true), 'engine');
    });

    it('goes on at once when the list does not come', async () => {
      assert.equal(await knownAfter(250, async () => null, false), 'engine');
    });

    it('asks again for a list that a lookup stopped waiting for', async () => {
      const answers = [null, null, createLexicon(PHRASEBOOK)];
      const services = { lexicon: async () => answers.shift() ?? null, isLexiconComing: () => answers.length > 0 };
      assert.notEqual(await arrivingLexicon(services), null);
      assert.equal(await arrivingLexicon(services), null);
    });
  });

  it('starts a download only for what needs the engine', () => {
    const status = { state: 'needs-download' as const, bytes: 1 };
    assert.equal(startsDownload(status, { needsEngine: true }), true);
    assert.equal(startsDownload(status, { needsEngine: false }), false);
    assert.equal(startsDownload(null, { needsEngine: true }), false);
  });

  describe('the cost above the button', () => {
    const status = { state: 'needs-download' as const, bytes: 1 };
    const known = createLexicon(PHRASEBOOK);
    const costOf = (text: string, more: { list?: Lexicon | null; isHeldUp?: boolean } = {}) => {
      // As on the screen: a list that is on its way is no list yet.
      const { list = known, isHeldUp = false } = more;
      const asked = { text, pair: { from: 'en', to: 'tr' }, ui: 'en', lexicon: list, detect: fakeDetect } as const;
      const request = text === '' ? null : readRequest(asked);
      return shownCost({ status, request, isListComing: list === null, isHeldUp });
    };

    it('stands there only for a text that nothing on the device can answer', () => {
      assert.equal(costOf('Where is the stop?'), status);
      assert.equal(costOf('How are you?'), null);
      assert.equal(costOf('Good morning'), null);
      assert.equal(costOf(''), null);
    });

    it('is not named for a text over the limit, which is refused and not translated', () => {
      assert.equal(costOf('Where is the stop? '.repeat(110).trim()), null);
      assert.equal(costOf('Where is the stop? '.repeat(100).trim()), status);
    });

    it('is not named while the word list is on its way, because the answer may be in it', () => {
      assert.equal(costOf('How are you?', { list: null }), null);
      assert.equal(costOf('Where is the stop?', { list: null }), null);
    });

    it('is named when the reader asked and the list was too slow', () => {
      assert.equal(costOf('Where is the stop?', { list: null, isHeldUp: true }), status);
    });

    it('is named when the word list does not come at all', () => {
      const asked = { text: 'How are you?', pair: { from: 'en', to: 'tr' }, ui: 'en', detect: fakeDetect } as const;
      const request = readRequest({ ...asked, lexicon: null });
      assert.equal(shownCost({ status, request, isListComing: false, isHeldUp: false }), status);
    });
  });
});

const row = (id: string, day: string, at: number, query = id) => ({
  id,
  day,
  at,
  query,
  from: 'de' as const,
  to: 'en' as const,
});

describe('days', () => {
  it('writes the newest day and the newest entry first', () => {
    const days = byDay([row('a', '2026-12-13', 1), row('b', '2026-12-14', 2), row('c', '2026-12-14', 3)]);
    assert.deepEqual(
      days.map(({ day, entries }) => [day, entries.map((entry) => entry.id)]),
      [
        ['2026-12-14', ['c', 'b']],
        ['2026-12-13', ['a']],
      ],
    );
  });

  it('keeps a full first day and drops the older ones when there are too many entries', () => {
    const days = byDay([
      row('a', '2026-12-14', 1),
      row('b', '2026-12-14', 2),
      row('c', '2026-12-13', 3),
      row('d', '2026-12-12', 4),
    ]);
    assert.deepEqual(
      newestDays(days, { count: 3, most: 1 }).map(({ day }) => day),
      ['2026-12-14'],
    );
    assert.deepEqual(
      newestDays(days, { count: 2, most: 9 }).map(({ day }) => day),
      ['2026-12-14', '2026-12-13'],
    );
  });

  it('names a day in the language of the reader', () => {
    const today = '2027-01-01';
    assert.equal(dayName('2027-01-01', today), 'today');
    assert.equal(dayName('2026-12-31', today), 'yesterday');
    assert.equal(dayName('2026-12-30', today), null);
    assert.equal(dayText('2026-12-26', { today: '2026-12-26', language: 'en' }), 'Saturday, 26 December');
    assert.equal(dayText('2026-12-26', { today, language: 'de' }), 'Samstag, 26. Dezember 2026');
  });

  it('finds the newest other day of the same lookup', () => {
    const others = otherDays([
      row('a', '2026-12-14', 9, 'Haus'),
      row('b', '2026-12-10', 5, 'Haus'),
      row('c', '2026-12-12', 6, 'Haus'),
      row('d', '2026-12-14', 7),
    ]);
    assert.equal(others.get('a'), '2026-12-12');
    assert.equal(others.get('d'), undefined);
  });
});

describe('sizes and signs', () => {
  it('writes megabytes as the reader compares them', () => {
    assert.equal(megabytes(20_400_000, 'en'), '20');
    assert.equal(megabytes(3_140_000, 'de'), '3,1');
  });

  it('does not say 100 percent before it is done', () => {
    assert.equal(percent(0.999), 99);
  });

  it('sees that an English sentence speaks to somebody', () => {
    assert.equal(addressesPerson('Do you want to drink tea?'), true);
    assert.equal(addressesPerson('The train is late.'), false);
  });
});

/** Every slot the word list builds (scripts/lexicon). A slot without words would show a bare form. */
const SLOTS = {
  tr: [
    'pl',
    'acc.sg',
    'dat.sg',
    'loc.sg',
    'abl.sg',
    'gen.sg',
    'poss.1sg',
    'poss.2sg',
    'poss.3sg',
    'inf',
    'neg.yor.3sg',
    ...['yor', 'past'].flatMap((tense) =>
      ['1sg', '2sg', '3sg', '1pl', '2pl', '3pl'].map((person) => `${tense}.${person}`),
    ),
  ],
  de: [
    'pl',
    'acc.sg',
    'dat.sg',
    'dat.pl',
    'part',
    ...['ich', 'du', 'er', 'wir', 'ihr', 'sie'].map((person) => `pres.${person}`),
  ],
  es: [
    'pl',
    'f',
    'f.pl',
    'acc.sg',
    'dat.sg',
    'part',
    'ger',
    'short',
    ...['pres', 'indef'].flatMap((tense) =>
      ['yo', 'tu', 'el', 'nosotros', 'vosotros', 'ellos'].map((person) => `${tense}.${person}`),
    ),
  ],
  en: ['pl', 'acc.sg', 'pres.she', 'ing', 'past', 'part', 'comp', 'sup'],
} as const;

describe('the name of a form', () => {
  for (const lang of ['tr', 'de', 'es', 'en'] as const) {
    it(`has a text for every slot of ${lang}`, () => {
      for (const slot of SLOTS[lang]) {
        const label = slotLabel(lang, slot);
        assert.ok(label, `${lang} ${slot} has no label`);
        // A key without a text comes back as the key itself. That German has the same keys is tested for all files at once.
        assert.notEqual(metaTitle('en', `word:${label.key}`), `word:${label.key}`);
      }
    });
  }

  it('is null for a slot of a later word list', () => {
    assert.equal(slotLabel('tr', 'opt.1pl'), null);
  });
});
