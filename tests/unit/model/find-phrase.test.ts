import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { findPhrase, phrasePattern } from '#app/lib/ai/features/find-phrase';
import type { Concept, PartOfSpeech, Word } from '#app/lib/dictionary/contracts';
import type { Lang } from '#app/lib/lang';

const word = (lemma: string, forms: Word['forms'] = {}, extra: Partial<Word> = {}): Word => ({
  lemma,
  forms,
  ...extra,
});

function concept(opts: { lang: Lang; word: Word; pos?: PartOfSpeech; band?: Concept['band'] }): Concept {
  const words = { en: word('meaning'), de: word('Bedeutung'), tr: word('anlam'), es: word('sentido') };
  const all = { en: '', de: '', tr: '', es: '' };
  return {
    id: opts.word.lemma,
    topic: 'first-words',
    band: opts.band ?? 1,
    pos: opts.pos ?? 'noun',
    words: { ...words, [opts.lang]: opts.word },
    example: all,
    exampleForm: all,
  };
}

const find = (concepts: Concept[], sentence: string, lang: Lang = 'de') =>
  findPhrase({ concepts, sentence, lang, into: 'en' });

const aufstehen = concept({ lang: 'de', pos: 'verb', word: word('aufstehen', { 'pres.1sg': 'steh|e| |auf|' }) });

describe('findPhrase, matching', () => {
  it('finds a split verb by a form of two words', () => {
    const found = find([aufstehen], 'Ich stehe um sieben auf.');
    assert.equal(found?.text, 'aufstehen');
    assert.equal(found?.meaning, 'meaning');
  });

  it('wants the words of a form in their order and whole', () => {
    assert.equal(find([aufstehen], 'Auf dem Berg stehe ich.'), null);
    assert.equal(find([aufstehen], 'Ich verstehe das auf Deutsch.'), null);
  });

  it('finds a variant, an article-free form and a lemma in any case', () => {
    const colour = concept({ lang: 'en', word: word('color', {}, { variants: ['colour'] }) });
    assert.equal(find([colour], 'What COLOUR is it?', 'en')?.text, 'color');
    const thing = concept({ lang: 'en', word: word('to sleep'), pos: 'verb' });
    assert.equal(find([thing], 'I sleep well.', 'en')?.text, 'to sleep');
  });

  it('uses Turkish case rules', () => {
    const light = concept({ lang: 'tr', word: word('ışık') });
    const found = find([light], 'IŞIK çok güzel.', 'tr');
    assert.equal(found?.text, 'ışık');
    assert.match('IŞIK yandı.', found?.pattern ?? /never/);
    const city = concept({ lang: 'tr', word: word('iyilik') });
    assert.match('İYİLİK yap.', find([city], 'Bir iyilik yap.', 'tr')?.pattern ?? /never/);
  });

  it('knows nothing of function words and words under three letters', () => {
    const concepts = [
      concept({ lang: 'de', word: word('weil'), pos: 'function' }),
      concept({ lang: 'de', word: word('Ei', { pl: 'Ei|er|' }) }),
    ];
    assert.equal(find(concepts, 'Weil die Eier und das Ei da sind.'), null);
    assert.equal(find([], 'Ein Satz.'), null);
  });
});

describe('findPhrase, choice', () => {
  const rare = concept({ lang: 'de', band: 3, word: word('Zahnarzt') });
  const common = concept({ lang: 'de', band: 1, word: word('Donnerstagabend') });
  const phrase = concept({ lang: 'de', pos: 'phrase', word: word('zu Hause') });
  const longer = concept({ lang: 'de', pos: 'phrase', word: word('Angst haben vor') });
  const sentence = 'Am Donnerstagabend habe ich zu Hause Angst, der Zahnarzt, Angst haben vor allem.';

  it('takes the longest fixed phrase before any single word', () => {
    assert.equal(find([rare, common, phrase], sentence)?.text, 'zu Hause');
    assert.equal(find([phrase, longer, rare], sentence)?.text, 'Angst haben vor');
  });

  it('takes the rarest word, then the longest', () => {
    assert.equal(find([common, rare], sentence)?.text, 'Zahnarzt');
    const other = concept({ lang: 'de', band: 3, word: word('allem') });
    assert.equal(find([other, rare], sentence)?.text, 'Zahnarzt');
  });
});

const unlisted = (phrase: string, lang: Lang) => phrasePattern({ phrase, lang, lexicon: null });

describe('phrasePattern without the word list', () => {
  it('takes the word as written and no longer word that starts like it', () => {
    assert.match('Mein Haus.', unlisted('das Haus', 'de'));
    assert.doesNotMatch('Die Hausaufgabe.', unlisted('das Haus', 'de'));
  });

  it('pairs i with İ and ı with I in Turkish', () => {
    assert.match('İyi günler.', unlisted('iyi', 'tr'));
    assert.match('IŞIK yandı.', unlisted('ışık', 'tr'));
    assert.doesNotMatch('Iyi.', unlisted('ışık', 'tr'));
  });

  it('refuses a phrase without a word', () => {
    assert.throws(() => unlisted('...', 'de'), /needs a word/u);
  });
});

describe('findPhrase, pattern', () => {
  it('finds every form as whole words in a new sentence', () => {
    const haus = concept({ lang: 'de', word: word('Haus', { pl: 'Häus|er|' }, { article: 'das' }) });
    const pattern = find([haus], 'Das Haus ist alt.')?.pattern;
    assert.ok(pattern);
    assert.equal(pattern.flags, 'iu');
    assert.match('Die häuser sind neu.', pattern);
    assert.match('Mein Haus.', pattern);
    assert.doesNotMatch('Die Hausaufgabe.', pattern);
    assert.doesNotMatch('Das Krankenhaus.', pattern);
    // \b would see a border between "Haus" and "ü".
    assert.doesNotMatch('Hausübung.', pattern);
  });

  it('finds a split verb that stands apart again', () => {
    const pattern = find([aufstehen], 'Ich stehe auf.')?.pattern;
    assert.match('Heute stehe ich spät auf.', pattern ?? /never/);
    assert.doesNotMatch('Ich stehe hier. Er ist auf dem Weg.', pattern ?? /never/);
  });
});
