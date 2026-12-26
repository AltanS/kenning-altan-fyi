/** The structural check must be able to fail. Each case breaks one good concept in one place. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Concept } from '#app/lib/dictionary/contracts';
import { checkConcepts, checkCoverage, checkInventory } from './check.ts';
import { buildConcept } from './concept.ts';
import { parseEntries, parseInventory, readInventory } from './source.ts';
import { unknownWords } from './vocabulary.ts';

const HEAD = 'id topic band pos en de es tr hint.en hint.de hint.es hint.tr'.split(' ').join('\t');
const ROW = ['key.lock', 'home', '1', 'noun', 'key', 'der Schlüssel', 'la llave', 'anahtar', 'for a door', 'für eine Tür', 'de una puerta', 'kapı için'].join('\t');
const ENTRY = `[key.lock]
ex: Where is my *key*? | Wo ist mein *Schlüssel*? | ¿Dónde está mi *llave*? | *Anahtarım* nerede?
de: pl Schlüssel
es: near clave
`;

function build(entry: string, row = ROW): Concept {
  const [first] = parseInventory(HEAD + '\n' + row + '\n');
  const [text] = parseEntries(entry, 'home.1.txt');
  assert.ok(first !== undefined && text !== undefined);
  return buildConcept(first, text);
}

function problemsOf(from: string, to: string): string {
  assert.ok(ENTRY.includes(from));
  return checkConcepts([build(ENTRY.replace(from, () => to))]).join('\n');
}

describe('checkConcepts', () => {
  it('accepts a good concept', () => assert.deepEqual(checkConcepts([build(ENTRY)]), []));
  it('finds a form that is not a form of the word', () => assert.match(problemsOf('*Schlüssel*', '*Schloss*'), /key\.lock de: "Schloss" is not in the forms/u));
  it('finds a form that stands twice', () => assert.match(problemsOf('Where is my *key*?', 'My key is my *key*.'), /not there exactly once/u));
  it('finds a form that also stands inside another word', () => assert.match(problemsOf('Where is my *key*?', 'The monkey has my *key*.'), /inside another word/u));
  it('finds a sentence with nine words', () => assert.match(problemsOf('Where is my *key*?', 'I do not know where my new *key* is.'), /9 words/u));
  it('finds a missing Spanish question mark', () => assert.match(problemsOf('¿Dónde', 'Dónde'), /do not match/u));
  it('finds an exclamation mark', () => assert.match(problemsOf('my *key*?', 'my *key*!'), /exclamation mark/u));
  it('finds a word that is there twice', () => assert.match(problemsOf('near clave', 'also clave; near clave'), /"clave" is there twice/u));
  it('finds two concepts with one example', () => assert.match(checkConcepts([build(ENTRY), build(ENTRY)]).join('\n'), /is the example of key\.lock, key\.lock/u));
});

describe('entries', () => {
  it('needs a German plural by hand', () => assert.throws(() => build(ENTRY.replace('de: pl Schlüssel\n', '')), /needs its plural by hand/u));
  it('needs one marked word per sentence', () => assert.throws(() => build(ENTRY.replace('*key*', 'key')), /one word between two stars/u));
  it('needs four sentences', () => assert.throws(() => build(ENTRY.replace(' | *Anahtarım* nerede?', '')), /four sentences/u));
  it('refuses a hint in one language only', () => assert.throws(() => build(ENTRY, ROW.replace('für eine Tür', '')), /all four languages/u));
  it('gives verb forms to one language of a phrase', () => {
    const row = ['be-called', 'people', '2', 'phrase', 'be called', 'heißen', 'llamarse', 'adı olmak', '', '', '', ''].join('\t');
    const example = 'ex: The dog *is called* Max. | Der Hund *heißt* Max. | El perro *se llama* Max. | Köpeğin *adı* Max.\n';
    const { de, tr } = build('[be-called]\n' + example + 'de: as verb\n', row).words;
    assert.equal(de.forms['pres.er'], 'heiß|t|');
    assert.equal(de.aux, 'haben');
    assert.deepEqual(tr.forms, {});
  });
  it('marks a noun that nobody counts', () => {
    const { forms, uncountable } = build(ENTRY.replace('pl Schlüssel', 'pl -')).words.de;
    assert.deepEqual({ forms, uncountable }, { forms: {}, uncountable: true });
  });
});

describe('a note about one language', () => {
  const NOTED = ENTRY + 'tr note: My key: {anahtarım} | Mein Schlüssel: {anahtarım} | Mi llave: {anahtarım} | Benimki: {anahtarım}\n';
  const problems = (from: string, to: string): string => {
    assert.ok(NOTED.includes(from));
    return checkConcepts([build(NOTED.replace(from, () => to))]).join('\n');
  };

  it('is kept with the language it is about, and only there', () => {
    assert.equal(build(ENTRY).notes, undefined);
    const { notes } = build(NOTED);
    assert.deepEqual(Object.keys(notes ?? {}), ['tr']);
    assert.equal(notes?.tr?.de, 'Mein Schlüssel: {anahtarım}');
    assert.deepEqual(checkConcepts([build(NOTED)]), []);
  });
  it('needs the texts of all four languages', () => assert.throws(() => build(NOTED.replace(' | Benimki: {anahtarım}', '')), /a note has four texts/u));
  it('needs a language that there is', () => assert.throws(() => build(NOTED.replace('tr note', 'fr note')), /unknown or double/u));
  it('cites the same words in every text', () => assert.match(problems('Mi llave: {anahtarım}', 'Mi llave: {anahtar}'), /key\.lock tr note, es: cites "anahtar"/u));
  it('finds a brace that is left open', () => assert.match(problems('Mi llave: {anahtarım}', 'Mi llave: {anahtarım'), /tr note, es: a brace without its other half/u));
  it('finds a long dash', () => assert.match(problems('My key:', 'My key —'), /tr note, en: a long dash/u));
});

describe('checkInventory', () => {
  const rows = readInventory();
  it('accepts the real inventory', () => assert.deepEqual(checkInventory(rows), []));
  it('finds a double id and a wrong size', () => assert.match(checkInventory([...rows, ...rows.slice(0, 1)]).join('\n'), /is there twice[^]*501 concepts/u));
  it('finds a shared word without a hint', () => {
    const bare = rows.map((row) => (row.id === 'play.game' ? { ...row, 'hint.en': '' } : row));
    assert.match(checkInventory(bare).join('\n'), /play\.game needs a hint/u);
  });
  it('finds a missing entry', () => assert.match(checkCoverage(rows, [], [1]).join('\n'), /hello has no entry/u));
});

describe('unknownWords', () => {
  const extra = { functionWords: { en: ['where', 'is', 'my'], de: ['wo', 'ist', 'mein'], es: ['dónde', 'está', 'mi'], tr: ['nerede'] }, names: [] };
  it('knows the words of the list and the function words', () => assert.deepEqual(unknownWords([build(ENTRY)], extra), []));
  it('names a word from outside', () => assert.deepEqual(unknownWords([build(ENTRY.replace('Where is', 'Behold'))], extra), ['en key.lock: behold']));
});
