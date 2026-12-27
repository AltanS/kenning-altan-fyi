import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import type { GuardResult } from '#app/lib/ai/contracts';
import { checkTranslation, exampleLines, matchedParts, talkLine } from '#app/lib/ai/lm/guards';
import { LANGS } from '#app/lib/lang';
import fixture from './translations.fixture.json';

const pairs = z
  .array(z.object({ run: z.string(), dir: z.string(), source: z.string(), out: z.string() }))
  .parse(fixture);

const failureOf = (result: GuardResult) => (result.ok ? 'ok' : result.failure);

function translation(source: string, text: string, to: 'de' | 'tr' = 'tr'): string {
  return failureOf(checkTranslation({ source, text, to }));
}

const SOURCE = 'Ich habe den Termin beim Zahnarzt auf Donnerstag verschoben.';
const GOOD = 'Dişçi randevumu Perşembe gününe erteledim.';

describe('checkTranslation', () => {
  it('passes the real outputs of both runtimes and the bench', () => {
    assert.ok(pairs.length >= 19);
    for (const pair of pairs) {
      const to = z.enum(LANGS).parse(pair.dir.slice(-2));
      assert.equal(failureOf(checkTranslation({ source: pair.source, text: pair.out, to })), 'ok', pair.out);
    }
  });

  it('stops each kind of bad output', () => {
    assert.equal(translation(SOURCE, '  '), 'empty');
    assert.equal(translation(SOURCE, 'Erteledim.'), 'length-ratio');
    assert.equal(translation(SOURCE, `${GOOD} `.repeat(5)), 'length-ratio');
    assert.equal(translation('Der Zug kommt um 15 Uhr an.', 'Tren saat 16 gibi geliyor.'), 'new-number');
    assert.equal(translation(SOURCE, 'Ich habe den Termin auf Donnerstag verlegt, weil es so ist.'), 'wrong-language');
    assert.equal(translation(SOURCE, `Çeviri: ${GOOD}`), 'markup');
    assert.equal(translation(SOURCE, `${GOOD} / Randevumu erteledim.`), 'markup');
    assert.equal(translation(SOURCE, `${GOOD}\n\nNot: resmi.`), 'markup');
    assert.equal(translation(SOURCE, `<think></think>${GOOD}`), 'think-tags');
  });

  it('takes off the stars and the remark that a small model adds, and leaves those of the source', () => {
    for (const added of [`**${GOOD}**`, `${GOOD} *(or: Randevumu erteledim.)*`, `${GOOD} (polite)`]) {
      assert.deepEqual(checkTranslation({ source: SOURCE, text: added, to: 'tr' }), { ok: true, text: GOOD }, added);
    }
    const starred = 'Randevumu *(dişçi)* erteledim.';
    assert.deepEqual(checkTranslation({ source: 'Ich habe den Termin *(Zahnarzt)* verschoben.', text: starred, to: 'tr' }), { ok: true, text: starred });
  });

  it('allows what the source has too', () => {
    assert.equal(translation('- Wir kommen morgen mit dem Bus.', '- Yarın otobüsle geleceğiz.'), 'ok');
  });

  it('does not judge a very short source by its ratio', () => {
    assert.equal(translation('Er', 'O'), 'ok');
    assert.equal(translation('Nö', 'Hayır'), 'ok');
    assert.equal(translation('Tschüss!', 'Hoşça kal!'), 'ok');
    assert.equal(translation('Ja', 'Bu kelime evet demektir, yani onay.'), 'length-ratio');
  });
});

const SENTENCE = 'Mir ist kalt, ich ziehe eine Jacke an.';
const ENGLISH = 'I am cold, I am putting on a jacket.';
const PARTS = 'eine Jacke = a jacket\nMir ist kalt = I am cold\nich ziehe ... an = I am putting on';
const parts = (answer: string) => matchedParts({ answer, sentence: SENTENCE, translation: ENGLISH });

describe('matchedParts', () => {
  it('shows the parts in the order of the sentence', () => {
    assert.deepEqual(parts(PARTS), {
      ok: true,
      text: 'Mir ist kalt = I am cold\nich ziehe ... an = I am putting on\neine Jacke = a jacket',
    });
  });

  it('drops a line that is not in a sentence, has three sides or uses a word twice', () => {
    const answer = `${PARTS}\neine Hose = a jacket\nkalt = cold\nJacke = a = jacket`;
    assert.deepEqual(parts(answer), parts(PARTS));
  });

  it('fails the whole answer on an empty side', () => {
    for (const bad of ['Jacke =', '= jacket', 'Jacke = ...', 'eine Jacke', 'zu Hause =', 'zu Hause']) {
      assert.equal(failureOf(parts(`${PARTS}\n${bad}`)), 'empty', bad);
    }
  });

  it('shows nothing for fewer than two parts or less than half of the sentence', () => {
    assert.equal(failureOf(parts('Mir ist kalt = I am cold')), 'not-in-sentence');
    assert.equal(failureOf(parts('Mir = I\nJacke = jacket')), 'not-in-sentence');
  });
});

const examples = (answer: string) =>
  exampleLines({ answer, lang: 'de', phrase: /angst vor/iu, own: 'Ich habe Angst vor Hunden.' });

describe('exampleLines', () => {
  it('keeps the good lines and drops the rest', () => {
    const answer = 'Ich habe Angst vor Hunden.\nHast du Angst vor der Prüfung?\nDas ist gut.';
    assert.deepEqual(examples(answer), { ok: true, text: 'Hast du Angst vor der Prüfung?' });
  });

  it('says why nothing is left', () => {
    assert.equal(failureOf(examples('')), 'empty');
    assert.equal(failureOf(examples('Ich habe Angst vor Hunden.')), 'repeat');
    assert.equal(failureOf(examples('Das ist gut.')), 'not-in-sentence');
    assert.equal(failureOf(examples('Tienes angst vor los perros y las arañas, por favor.')), 'wrong-language');
    assert.equal(failureOf(examples('**Er hat Angst vor der Prüfung.**')), 'markup');
    assert.equal(
      failureOf(examples('Ich habe auch heute noch immer sehr große Angst vor dem großen Hund von meinem Nachbarn.')),
      'too-long',
    );
  });
});

describe('talkLine', () => {
  const line = (text: string) =>
    failureOf(talkLine({ text, lang: 'de', card: 'Ein Brötchen kostet 40 Cent.', said: ['Ich nehme 2.'] }));

  it('passes a line in role with numbers from the card or the learner', () => {
    assert.equal(line('Gern, das sind 40 Cent für 2. Noch etwas?'), 'ok');
  });

  it('stops each kind of bad line', () => {
    assert.equal(line(''), 'empty');
    assert.equal(line('Sure, would you like anything else with that?'), 'wrong-language');
    assert.equal(line('Das macht 90 Cent.'), 'new-number');
    assert.equal(line('Das ist nicht richtig.'), 'verdict');
    assert.equal(line('Ja? Und? Noch was?'), 'too-long');
    assert.equal(line('**Gern.**'), 'markup');
  });
});
