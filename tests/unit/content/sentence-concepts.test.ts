/** A bank sentence is listed under a concept only when the written form, or a translation, says so. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Concept } from '../../../app/lib/dictionary/contracts.ts';
import type { Lang } from '../../../app/lib/lang.ts';
import { mentionFinder, supportedConcepts, translatedFinder } from '../../../scripts/content/sentences/concepts.ts';
import { concept } from './harness.ts';

const word = (lemma: string, also: string[] = []) => ({ lemma, forms: {}, also });
const CONCEPTS: Concept[] = [
  concept('swim', { en: word('swim', ['swims']), es: word('nadar', ['nada']) }),
  concept('girl', { en: word('girl'), tr: word('kız') }),
  concept('daughter', { en: word('daughter'), tr: word('kız') }),
  concept('girlfriend', { en: word('girlfriend'), tr: word('kız arkadaş', ['kız arkadaşın']) }),
  concept('still', { en: word('still'), tr: word('hâlâ', ['daha']) }),
  concept('she', { en: word('she'), de: word('sie') }),
  concept('they', { en: word('they'), de: word('sie') }),
  concept('you.formal', { en: word('you'), de: word('Sie') }),
  concept('i', { en: word('I'), tr: word('ben') }),
  concept('one', { en: word('one'), tr: word('bir') }),
  concept('you-are-welcome', { es: word('de nada', ['por nada']) }),
  concept('nothing', { en: word('nothing'), es: word('nada') }),
  concept('be', { en: word('be', ['is']), de: word('ist') }),
  concept('be.state', { en: word('be', ['is']), de: word('ist') }),
  concept('have', { en: word('have', ['has']) }),
];
const FUNCTION_WORDS = { es: ['nada'], tr: ['daha', 'bir', 'ben'], de: ['sie', 'Sie'], en: ['she', 'they', 'you', 'I'] } satisfies Partial<Record<Lang, string[]>>;

function functionWordsOf(lang: Lang): string[] {
  return new Map(Object.entries(FUNCTION_WORDS)).get(lang) ?? [];
}

function conceptsOf(lang: Lang, text: string, translation: string): string[] {
  const mentions = mentionFinder(CONCEPTS, lang, functionWordsOf(lang))(text);
  return supportedConcepts(mentions, translatedFinder(CONCEPTS, FUNCTION_WORDS)([{ lang: 'en', text: translation }]));
}

describe('the concepts of a bank sentence', () => {
  it('does not take "nothing" for "he swims"', () => {
    assert.deepEqual(conceptsOf('es', 'Nada es gratis.', "Nothing's free."), []);
    assert.deepEqual(conceptsOf('es', 'Él nada bien.', 'He swims well.'), ['swim']);
  });

  it('does not count a part of a longer listed phrase', () => {
    assert.deepEqual(conceptsOf('tr', 'Kız arkadaşın kim?', "Who's your girlfriend?"), ['girlfriend']);
    assert.deepEqual(conceptsOf('tr', 'Bu kız kim?', "Who's this girl?"), ['girl']);
  });

  it('keeps "still" only when the translation says it', () => {
    assert.deepEqual(conceptsOf('tr', 'Daha iyi bir şey umuyoruz.', "We're hoping for something better."), []);
    assert.deepEqual(conceptsOf('tr', 'O daha burada.', "He's still here."), ['still']);
  });

  it('keeps a pronoun that is also a function word, and wants proof for "bir" as "one"', () => {
    assert.deepEqual(conceptsOf('tr', 'Ben geldim.', 'Arrived.'), ['i']);
    assert.deepEqual(conceptsOf('tr', 'Bir köpek var.', 'There is a dog.'), []);
  });

  it('reads "is" in "it\'s", and "has" in "he\'s got"', () => {
    assert.deepEqual(conceptsOf('de', 'Es ist süß.', "It's sweet."), ['be', 'be.state']);
    assert.deepEqual(conceptsOf('de', 'Er ist da.', "He's got it."), []);
  });

  it('counts the past of "to be" in a translation, which the word list lacks', () => {
    const shown = translatedFinder(CONCEPTS, FUNCTION_WORDS);
    assert.ok(shown([{ lang: 'de', text: 'Er war langsam.' }]).has('be'));
    assert.ok(!shown([{ lang: 'de', text: 'Er kommt.' }]).has('be'));
  });

  it('takes a polite formula only when it stands as its own part', () => {
    assert.deepEqual(conceptsOf('es', 'Gracias, de nada.', "You're welcome."), ['you-are-welcome']);
    assert.ok(!conceptsOf('es', 'Gracias por nada.', 'Thanks for nothing.').includes('you-are-welcome'));
    assert.deepEqual(conceptsOf('es', 'Gracias por nada.', 'Thanks for nothing.'), ['nothing']);
  });

  it('reads "Sie" by the translation', () => {
    assert.deepEqual(conceptsOf('de', 'Wo unterrichten Sie?', 'Where do you teach?'), ['you.formal']);
    assert.deepEqual(conceptsOf('de', 'Wo unterrichtet sie?', 'Where does she teach?'), ['she']);
  });
});
