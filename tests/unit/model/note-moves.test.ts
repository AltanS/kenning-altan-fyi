/** The moves beside a sentence, at their edges: what is sent, what a cut answer loses, and what a guard stops. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  createExamples,
  createSecondTranslation,
  createSentenceParts,
  type ExamplesRequest,
} from '#app/lib/ai/tutor/note-moves';
import { infoOf } from '#app/lib/ai/tutor/results';
import type { SecondRequest } from '#app/lib/ai/contracts';
import { LETTERS_PER_TOKEN, type TutorModel } from '#app/lib/ai/tutor/contracts';
import { translationFacts } from '#app/lib/ai/tutor/moves/second-translation';
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import { repoLexicon } from '../../../scripts/ai-gates/repo-lexicon';
import { createFakeModelPort, FAKE_MODELS, type FakeScript } from '../../support/fake-model-port';
import { GEMMA } from './small-tutor';

const ON_DEVICE = { ...GEMMA, ref: FAKE_MODELS.small.ref };
const MIDDLE: TutorModel = { ...GEMMA, place: 'cloud', cls: 'middle', ref: FAKE_MODELS.middle.ref };

function moves(
  script: FakeScript,
  { model = ON_DEVICE, lexicon = null }: { model?: TutorModel; lexicon?: Lexicon | null } = {},
) {
  const port = createFakeModelPort(script);
  const deps = { port, info: infoOf, model: async () => model, content: { lexicon: async () => lexicon } };
  return {
    asked: port.asked,
    parts: createSentenceParts(deps),
    examples: createExamples(deps),
    second: createSecondTranslation(deps),
  };
}

describe('the parts of a sentence', () => {
  const ANSWER = 'Mir ist kalt = I am cold\nich ziehe ... an = I am putting on\neine Jacke = a jacket';
  const REQUEST = {
    sentence: 'Mir ist kalt, ich ziehe eine Jacke an.',
    lang: 'de',
    translation: 'I am cold, I am putting on a jacket.',
    translationLang: 'en',
  } as const;

  it('are asked for with the wording of the blind test, and come back as notes', async () => {
    const { parts, asked } = moves([{ text: ANSWER }]);
    const answer = await parts(REQUEST);
    assert.deepEqual(answer.state === 'ok' && answer.value, [
      { kind: 'part', words: ['Mir ist kalt'], text: 'I am cold' },
      { kind: 'part', words: ['ich ziehe ... an'], text: 'I am putting on' },
      { kind: 'part', words: ['eine Jacke'], text: 'a jacket' },
    ]);
    const example = {
      role: 'user',
      content: 'German: Mir ist kalt, ich ziehe eine Jacke an.\nEnglish: I am cold, I am putting on a jacket.',
    };
    assert.deepEqual(asked[0]?.request.messages, [example, { role: 'assistant', content: ANSWER }, example]);
    assert.equal(asked[0]?.request.temperature, 0);
    assert.equal(
      asked[0]?.request.system,
      'You match the parts of a sentence with the parts of its translation.\n' +
        'Write one line for each part: words copied from the German sentence = words copied from the English sentence\n' +
        'Keep words together that only make sense together, for example a verb with its preposition or a fixed phrase. If a verb is split, write both parts with ... between them.\n' +
        'Copy exactly. Write at most 6 lines. Write nothing else.',
    );
  });

  it('are not asked for in a long sentence', async () => {
    const { parts, asked } = moves(() => ({ text: ANSWER }));
    assert.deepEqual(await parts({ ...REQUEST, sentence: 'a'.repeat(201) }), { state: 'refused', failure: 'too-long' });
    assert.equal(asked.length, 0);
    await parts({ ...REQUEST, sentence: 'a'.repeat(200) });
    assert.equal(asked.length, 1);
  });

  it('lose the line that the token limit cut, and only that one', async () => {
    const text = `${ANSWER}\neine`;
    const { parts } = moves([{ text, finish: 'length' }, { text }]);
    const cut = await parts(REQUEST);
    assert.equal(cut.state === 'ok' && cut.value.length, 3);
    const whole = await parts(REQUEST);
    assert.deepEqual(whole.state === 'ok' && whole.value, []);
  });

  it('are a problem and no empty list when the learner stops them', async () => {
    const { parts } = moves(() => ({ text: ANSWER }));
    assert.deepEqual(await parts({ ...REQUEST, signal: AbortSignal.abort() }), {
      state: 'problem',
      problem: 'stopped',
    });
  });
});

describe('more sentences with a phrase', () => {
  const REQUEST: ExamplesRequest = {
    lang: 'de',
    level: 'B1',
    phrase: { text: 'warten auf', meaning: 'to wait for', pattern: /wart\p{L}*[^.!?]* auf/iu },
    own: 'Wir warten auf den Zug.',
  };

  it('are asked for with the wording of the blind test, at A2 for a small model, one note for each', async () => {
    const { examples, asked } = moves([
      { text: 'Ich warte auf den Bus.\nWarte auf mich!' },
      { text: 'OK' },
      { text: 'Warte auf mich.' },
    ]);
    const answer = await examples(REQUEST);
    assert.deepEqual(answer.state === 'ok' && answer.value, [
      { kind: 'example', words: ['warten auf'], text: 'Ich warte auf den Bus.' },
      { kind: 'example', words: ['warten auf'], text: 'Warte auf mich!' },
    ]);
    assert.equal(
      asked[0]?.request.system,
      'Write two short German sentences that use the given phrase, for a learner at level A2.\n' +
        'Write what people really say in daily life. Every sentence must be complete, correct and make sense. Do not add words like "now" or "today" only to make a sentence longer.\n' +
        '"Mein", "dein" and "unser" must fit the person: "ich ... mein", "wir ... unser". Food "schmeckt", it does not "gefällt".\n' +
        'One sentence per line. No numbers, no translation, no other text.',
    );
    assert.deepEqual(asked[0]?.request.messages.at(-1), { role: 'user', content: 'Phrase: warten auf (to wait for)' });
  });

  it('are refused when they only repeat the sentence of the reader', async () => {
    const { examples } = moves(() => ({ text: REQUEST.own }));
    assert.deepEqual(await examples(REQUEST), { state: 'refused', failure: 'repeat' });
  });

  it('lose the sentence that the token limit cut', async () => {
    const { examples } = moves([{ text: 'Ich warte auf den Bus.\nWartest du auf', finish: 'length' }], {
      model: MIDDLE,
    });
    const answer = await examples(REQUEST);
    assert.deepEqual(answer.state === 'ok' && answer.value.map(({ text }) => text), ['Ich warte auf den Bus.']);
  });

  it('are read once more by a small model, which writes others for those that it would mend', async () => {
    const first = { text: 'Ich warte auf dem Bus.\nWarte auf mich!' };
    const again = { text: 'Warte auf mich!\nWartest du auf Anna?' };
    const { examples, asked } = moves([
      first,
      { text: 'Ich warte auf den Bus.' },
      { text: 'OK' },
      again,
      { text: 'OK' },
    ]);
    const answer = await examples(REQUEST);
    assert.deepEqual(answer.state === 'ok' && answer.value.map(({ text }) => text), [
      'Warte auf mich!',
      'Wartest du auf Anna?',
    ]);
    assert.deepEqual(
      asked.map(({ request }) => request.temperature),
      [0.2, 0, 0, 0.6, 0],
    );
  });

  it('are refused when the small model would mend each of them', async () => {
    const { examples } = moves(({ request }) => ({
      text: request.system.startsWith('Write two') ? 'Ich warte auf dem Bus.' : 'Ich warte auf den Bus.',
    }));
    assert.deepEqual(await examples(REQUEST), { state: 'refused', failure: 'empty' });
  });

  it('say which case a Turkish verb goes with', async () => {
    const phrase = { text: 'telefon etmek', meaning: 'to call', pattern: /telefon et/iu };
    const { examples, asked } = moves([{ text: 'Anneme telefon ettim.\nBana telefon et!' }], { model: MIDDLE });
    await examples({ ...REQUEST, lang: 'tr', phrase });
    assert.equal(
      asked[0]?.request.messages.at(-1)?.content,
      'Phrase: telefon etmek (to call)\nUsed as: birine telefon etmek',
    );
  });
});

describe('a second translation', () => {
  const GOOD = 'Dişçi randevumu Perşembe gününe erteledim.';
  const REQUEST: SecondRequest = {
    text: 'Ich habe den Termin beim Zahnarzt auf Donnerstag verschoben.',
    first: 'Dişçi randevusunu Perşembe gününe aldım.',
    from: 'de',
    to: 'tr',
  };

  it('is asked for with the rule for "you" of German and Turkish, both ways', async () => {
    const back = 'Ich habe den Zahnarzttermin auf Donnerstag verlegt.';
    const { second, asked } = moves([{ text: GOOD }, { text: back }]);
    const answer = await second(REQUEST);
    assert.deepEqual(answer.state === 'ok' && answer.value, { text: GOOD, isSame: false });
    await second({ text: GOOD, first: 'x', from: 'tr', to: 'de' });
    const [there, here] = asked.map(({ request }) => request);
    assert.match(
      there?.system ?? '',
      /between German and Turkish\. Keep the meaning exactly.*German du is Turkish sen/,
    );
    assert.equal(
      there?.messages.at(-1)?.content,
      `Translate from German to Turkish. Reply with the translation only.\n\n${REQUEST.text}`,
    );
    assert.equal(there?.temperature, 0);
    assert.match(here?.system ?? '', /between Turkish and German\. .*German du is Turkish sen/);
    assert.match(here?.messages[0]?.content ?? '', /^Translate from Turkish to German\./);
  });

  it('comes with three examples and the words of the list for a small model, and with neither for a bigger one', async () => {
    const answers: FakeScript = [{ text: 'Kulağın ağrıyor mu?' }, { text: 'Kulağın ağrıyor mu?' }];
    const request = { ...REQUEST, text: 'Does your ear hurt?', from: 'en' } as const;
    const small = moves(answers, { lexicon: repoLexicon() });
    await small.second(request);
    const messages = small.asked[0]?.request.messages ?? [];
    assert.equal(messages.length, 7);
    assert.equal(messages[1]?.content, 'Komşumun eski bir arabası var.');
    assert.match(
      messages.at(-1)?.content ?? '',
      /\n\nFrom the dictionary: .*ear = kulak \(kulağın, kulağı, kulağa\).*\n\nDoes your ear hurt\?$/,
    );

    const middle = moves(answers, { lexicon: repoLexicon(), model: MIDDLE });
    await middle.second(request);
    assert.equal(middle.asked[0]?.request.messages.length, 1);
    assert.doesNotMatch(middle.asked[0]?.request.messages[0]?.content ?? '', /dictionary/);
  });

  it('leaves out the common words of a long text and never one half of a line', () => {
    const lexicon = repoLexicon();
    const text = 'The ear and the house and the dog and the water and the doctor and the kitchen are big.';
    const all = translationFacts({ text, from: 'en', to: 'tr', lexicon, mostTokens: 500 }).words;
    const some = translationFacts({ text, from: 'en', to: 'tr', lexicon, mostTokens: 30 }).words;
    assert.ok(some.length > 0 && some.length < all.length);
    assert.ok(some.every((line) => all.includes(line)));
    assert.ok(some.join('').length <= 30 * LETTERS_PER_TOKEN);
  });

  it('is refused by the guard and at the token limit', async () => {
    const { second } = moves([{ text: 'Ja.' }, { text: GOOD, finish: 'length' }]);
    assert.deepEqual(await second(REQUEST), { state: 'refused', failure: 'length-ratio' });
    assert.deepEqual(await second(REQUEST), { state: 'refused', failure: 'too-long' });
  });

  it('is the same when only spaces, quotes, the last mark or case differ', async () => {
    const { second } = moves([{ text: '“DİŞÇİ  randevumu Perşembe gününe erteledim”' }]);
    const answer = await second({ ...REQUEST, first: GOOD });
    assert.equal(answer.state === 'ok' && answer.value.isSame, true);
  });

  it('goes paragraph by paragraph above 600 characters and keeps the breaks', async () => {
    const paragraph = 'Am Samstag wollen wir auf dem Markt frisches Gemüse kaufen. '.repeat(6).trim();
    const turkish = 'Cumartesi günü pazardan taze sebze alacağız. '.repeat(6).trim();
    const { second, asked } = moves([{ text: turkish }, { text: turkish }]);
    const answer = await second({ ...REQUEST, text: `${paragraph}\n\n${paragraph}` });
    assert.equal(answer.state === 'ok' && answer.value.text, `${turkish}\n\n${turkish}`);
    assert.equal(asked.length, 2);
    // A long paragraph gets the room that it needs, whatever the row of the table says.
    assert.equal(asked[0]?.request.maxTokens, Math.ceil(paragraph.length / 2) + 40);
  });
});
