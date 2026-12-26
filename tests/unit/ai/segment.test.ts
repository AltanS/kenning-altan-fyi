import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { MAX_PIECE, forEngine, fromEngine, pieces } from '#app/lib/ai/translate/segment';
import type { Lang } from '#app/lib/lang';

const TEXTS: [Lang, string][] = [
  ['de', 'Guten Tag! Ich komme morgen.'],
  ['de', 'Einkauf:\n- Brot\n- Milch\n* Eier\n• Salz'],
  ['en', '1. Open the door.\n2) Close it.\n10. Done.'],
  ['de', 'Mehr unter https://www.example.de/kurs?id=12&lang=de oder per Mail an info@example.de.'],
  ['en', 'See www.example.com. Then write to a.b+c@mail.example.org today.'],
  ['de', 'Ich freue mich 😀 auf dich ❤️! Bis bald 👋🏽'],
  ['en', '👨‍👩‍👧 🇩🇪 🎉'],
  ['de', 'Dr. Müller kommt z. B. um 8 Uhr, d. h. bald, mit Prof. Kaya usw. und bzw. auch nicht.'],
  ['en', 'Mr. Smith and Mrs. Jones, e.g. at 5 p.m. today, i.e. soon. Dr. Who vs. St. John etc.'],
  ['tr', 'Dr. Ayşe vb. geldi. Atatürk Cad. No. 5 örn. burada. 3. kat boş.'],
  ['es', 'El Sr. García y la Sra. López viven en EE. UU. p. ej. desde la pág. 3.'],
  ['de', 'ACHTUNG BAUSTELLE BETRETEN VERBOTEN'],
  ['tr', 'ISPARTA ÇOK GÜZEL BİR ŞEHİR'],
  ['de', 'Erste Zeile\r\nZweite Zeile\r\n\r\nVierte Zeile\r\n'],
  ['de', 'Donau\u00ADdampf\u00ADschiff fährt.'],
  ['de', ''],
  ['de', '   '],
  ['de', '\n\n\n'],
  ['en', '  leading and trailing space  '],
  ['en', '12345 67,89 € !!! ???'],
  ['en', 'No full stop here'],
  ['en', 'a '.repeat(2500)],
  ['en', 'x'.repeat(5000)],
  ['de', 'ein Wort, '.repeat(500)],
  ['en', 'clause; another: third, '.repeat(200)],
  ['en', `${'y'.repeat(299)}😀${'z'.repeat(50)}`],
  ['en', '𝒜'.repeat(400)],
  ['de', '<b>Achtung</b>: Die Tür ist <i>offen</i>.'],
  ['de', '\t\tEingerückt.\n    Noch mehr.'],
  ['en', '- \n- item\n-\n'],
  ['de', 'Er sagte: „Komm her.“ Dann ging er.'],
  ['es', '¿Dónde estás? ¡Aquí! Vale...'],
  ['tr', 'Merhaba... Nasılsın?! İyiyim.'],
  ['en', 'http://a.example/path.with.dots/and?q=1.2 is a link'],
  ['de', 'Am 3. Mai um 8.30 Uhr kostet es 3.500 Euro.'],
  ['en', 'Line one\rstill one. Two.'],
  ['en', 'Trailing newline\n'],
  ['en', '\nLeading newline'],
  ['de', 'Ein Satz mit einem Gedankenstrich - und weiter - bis zum Ende.'],
  ['en', 'Tabs\there. And\tthere.'],
];

const toEngine = (value: string, lang: Lang) =>
  pieces(value, lang)
    .filter((piece) => piece.kind === 'mt')
    .map((piece) => piece.text);

describe('pieces', () => {
  it('gives the text back, without soft hyphens, and no engine piece is over 300 characters', () => {
    assert.equal(TEXTS.length, 40);
    for (const [lang, text] of TEXTS) {
      const joined = pieces(text, lang)
        .map((piece) => piece.text)
        .join('');
      assert.equal(joined, text.replaceAll('\u00AD', ''));
      for (const piece of toEngine(text, lang)) assert.ok(piece.length <= MAX_PIECE, `${piece.length}: ${piece}`);
    }
  });

  it('does not cut a character in two', () => {
    for (const piece of toEngine(`x${'𝒜'.repeat(400)}`, 'en')) {
      assert.doesNotThrow(() => encodeURIComponent(piece));
    }
  });

  it('keeps list marks out of the engine, on the first line too', () => {
    assert.deepEqual(toEngine('1. Brot kaufen\n- Milch holen', 'en'), ['Brot kaufen', 'Milch holen']);
  });

  it('does not end a sentence after an abbreviation', () => {
    const cases: [Lang, string][] = [
      ['de', 'Er kommt z. B. Montag zu Dr. Kaya.'],
      ['en', 'Ask Mr. Smith, e.g. Monday.'],
      ['tr', 'Dr. Ayşe geldi.'],
      ['es', 'El Sr. García llegó.'],
    ];
    for (const [lang, text] of cases) assert.deepEqual(toEngine(text, lang), [text]);
  });

  it('copies what has no words', () => {
    assert.deepEqual(toEngine('https://example.de/a\n12 34\n😀', 'de'), []);
  });
});

describe('forEngine and fromEngine', () => {
  it('lowers and raises with the Turkish i', () => {
    const turkish = forEngine('ISPARTA ÇOK İYİ BİR ŞEHİR', 'tr');
    assert.equal(turkish.text, 'ısparta çok iyi bir şehir');
    assert.equal(fromEngine('istanbul is fine', turkish, 'tr'), 'İSTANBUL İS FİNE');
    assert.equal(fromEngine('istanbul is fine', turkish, 'en'), 'ISTANBUL IS FINE');
  });

  it('takes emoji out and puts them at the end', () => {
    const piece = forEngine('Ich freue mich 😀 auf dich ❤️!', 'de');
    assert.equal(piece.text, 'Ich freue mich auf dich!');
    assert.equal(fromEngine('I look forward to you!', piece, 'en'), 'I look forward to you! 😀❤️');
  });

  it('drops a dialogue mark that the text did not have', () => {
    const question = forEngine('Wo ist der Bahnhof?', 'de');
    assert.equal(fromEngine('- İstasyon nerede?', question, 'tr'), 'İstasyon nerede?');
    assert.equal(fromEngine('-5 derece', question, 'tr'), '-5 derece');
    assert.equal(fromEngine('- Evet.', forEngine('- Ja.', 'de'), 'tr'), '- Evet.');
  });

  it('leaves one capital word as it is', () => {
    assert.equal(forEngine('DEUTSCHLAND', 'de').shout, false);
  });
});
