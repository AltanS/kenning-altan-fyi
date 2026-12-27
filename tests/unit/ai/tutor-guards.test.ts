/** Each guard of the tutor with a text that it stops and one that it lets through. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ASK_TABLE, type GuardName } from '#app/lib/ai/tutor/ask-table';
import { firstFailure, type Checked } from '#app/lib/ai/tutor/guards';
import { changedWords } from '#app/lib/ai/tutor/moves/changed-words';

const LINE: Checked = { text: 'Ich nehme ein Brot, bitte.', lang: 'de', isProse: false, maxWords: 40 };
const PROSE = { lang: 'en', isProse: true } as const;
const SOURCE = 'Ich habe den Termin beim Zahnarzt auf Donnerstag verschoben.';
const PRICE = ['Ein Brot kostet 2 Euro 50.'];
const TOLD = ['Er geht nach Hause.'];

type Texts = [guard: GuardName, stopped: Partial<Checked>[], passed: Partial<Checked>[]];

const TEXTS: Texts[] = [
  ['empty', [{ text: '' }, { text: ' … ' }], [{ text: 'Ja.' }]],
  ['think-tags', [{ text: '<think>Hm.</think> Ja, gern.' }], [{ text: 'Ich denke, ja.' }]],
  ['markup', [{ text: 'Ja, **gern**.' }, { text: '# Antwort' }], [{ text: 'Ja, gern: ein Brot!' }]],
  [
    'wrong-language',
    [
      { text: 'I would like to have some bread and then I will go home.' },
      { text: 'Ich nehme 面包, bitte.' },
      { ...PROSE, text: 'Das Verb steht hier am Ende, weil der Satz mit einem Wort beginnt.' },
    ],
    [
      { text: 'Ich nehme ein Brot, bitte.' },
      { ...PROSE, text: 'In "weil ich heute keine Zeit habe" the verb stands at the end.' },
    ],
  ],
  ['too-long', [{ maxWords: 3, text: 'eins zwei drei vier' }], [{ maxWords: 3, text: 'eins zwei drei' }]],
  [
    'new-number',
    [{ known: PRICE, text: 'Das macht 3 Euro.' }],
    [
      { known: PRICE, text: 'Das macht 2 Euro 50.' },
      { known: PRICE, text: 'Gern.' },
    ],
  ],
  [
    'verdict',
    [
      { text: 'Ihr Satz ist fast richtig.' },
      { lang: 'en', text: 'Your sentence is correct.' },
      { lang: 'es', text: 'Su frase es correcta.' },
      { lang: 'tr', text: 'Cümlen güzel ama biraz kısa.' },
      { lang: 'tr', text: 'Bir yapay zeka olarak bunu söyleyemem.' },
    ],
    [
      { text: 'Das ist genau richtig für Sie.' },
      { lang: 'en', text: 'That was a big mistake at work.' },
      { lang: 'es', text: 'Esa es la calle correcta.' },
      { lang: 'tr', text: 'Evet, doğru yol bu.' },
      { lang: 'tr', text: 'Ben bir yapay zekayım, burada seninle sohbet ediyorum.' },
    ],
  ],
  [
    'repeat',
    [
      { said: ['Gern. Möchten Sie noch etwas trinken?'], text: 'Gut. Möchten Sie noch etwas trinken?' },
      { said: ['Schön!'], text: 'Schön!' },
    ],
    [{ said: ['Schön! Was noch?'], text: 'Schön! Dann bis morgen.' }],
  ],
  [
    'against-verdict',
    [
      { ...PROSE, text: 'Your answer is also correct.' },
      { ...PROSE, lang: 'de', text: 'Beide Antworten sind möglich.' },
    ],
    [
      { ...PROSE, text: 'Your answer would be right if the noun were masculine.' },
      { ...PROSE, lang: 'de', text: 'Mit einem anderen Verb steht hier der Dativ.' },
    ],
  ],
  [
    'unknown-form',
    [{ ...PROSE, known: TOLD, text: 'Here you need "gehst".' }],
    [{ ...PROSE, known: TOLD, text: 'Here you need "geht", as in "Sie geht heute".' }],
  ],
  [
    'not-in-sentence',
    [{ ...PROSE, known: TOLD, text: 'In "Wir kaufen Brot" the verb is second.' }],
    [{ ...PROSE, known: TOLD, text: 'In "Er geht" the verb is second.' }],
  ],
  [
    'length-ratio',
    [{ source: SOURCE, text: 'Ja.' }],
    [{ source: SOURCE, lang: 'tr', text: 'Dişçi randevumu Perşembe gününe erteledim.' }],
  ],
  ['no-such-line', [{ line: null }], [{ line: 'Ich nehme Brot.' }]],
  ['same', [{ line: 'ich nehme ein brot bitte' }], [{ line: 'Ich nehme eine Brot, bitte.' }]],
  ['too-far', [{ line: 'Wo kann man hier Kuchen kaufen?' }, { line: null }], [{ line: 'Ich nehme eine Brot, bitte.' }]],
];

describe('the guards of the tutor', () => {
  for (const [guard, stopped, passed] of TEXTS) {
    it('stop and pass by "' + guard + '"', () => {
      for (const over of stopped)
        assert.equal(firstFailure([guard], { ...LINE, ...over }), guard, JSON.stringify(over));
      for (const over of passed) assert.equal(firstFailure([guard], { ...LINE, ...over }), null, JSON.stringify(over));
    });
  }

  it('have such texts for each name in the ask table', () => {
    const tried = new Set(TEXTS.map(([guard]) => guard));
    const named = Object.values(ASK_TABLE).flatMap((row) => Object.values(row).flatMap(({ guards }) => guards));
    assert.deepEqual(
      [...new Set(named)].filter((guard) => !tried.has(guard)),
      [],
    );
  });

  it('name the first one that stops the text, and are refused without what they compare with', () => {
    assert.equal(
      firstFailure(['empty', 'markup', 'too-long'], { ...LINE, maxWords: 1, text: 'Ja, **gern**.' }),
      'markup',
    );
    assert.throws(() => firstFailure(['new-number'], LINE), /new-number has nothing to compare/);
  });
});

const changed = (said: string, better: string, lang: 'de' | 'tr' = 'de') => changedWords({ said, better, lang });

describe('the changed words of a line', () => {
  it('are read from the two lines: one in place of another, one that came in, one that went', () => {
    assert.deepEqual(changed('Ich habe nach Berlin gegangen.', 'Ich bin nach Berlin gegangen.'), [
      { from: 'habe', to: 'bin' },
    ]);
    assert.deepEqual(changed('Ich gehe Schule.', 'Ich gehe zur Schule.'), [{ from: '', to: 'zur' }]);
    assert.deepEqual(changed('Ich gehe zu nach Hause.', 'Ich gehe nach Hause.'), [{ from: 'zu', to: '' }]);
  });

  it('are one pair when they stand side by side, and two when one word moved', () => {
    assert.deepEqual(changed('Ich fahre mit der Bus.', 'Ich fahre mit einem Zug.'), [
      { from: 'der Bus', to: 'einem Zug' },
    ]);
    assert.deepEqual(changed('Heute ich gehe ins Kino.', 'Heute gehe ich ins Kino.'), [
      { from: 'ich', to: '' },
      { from: '', to: 'ich' },
    ]);
  });

  it('are none when only marks and capital letters differ, also in Turkish', () => {
    assert.deepEqual(changed('ich komme morgen', 'Ich komme morgen.'), []);
    assert.deepEqual(changed('istanbul çok güzel', 'İstanbul çok güzel!', 'tr'), []);
  });
});
