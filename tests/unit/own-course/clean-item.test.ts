/** What code puts right in an exercise before anybody reads it, because there is only one way to put it right. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { cleanItem, newItemId, toOwnDialogue, toOwnItem, toOwnPart } from '#app/lib/own-course/assemble';
import type { ItemDraft } from '#app/lib/own-course/draft';
import { item, PART } from './fixtures';

const { before, other, situation, meaning, why } = item('Ankara');
const gap = (own: { sentence: string; answers: string[] }): ItemDraft => ({ type: 'gap', hint: null, before, other, situation, meaning, why, wrong: [{ answer: 'oturuyorum.', mistake: 'person' }], ...own });

describe('an exercise is cleaned', () => {
  it('of a space before a mark, but not before three dots', () => {
    const clean = cleanItem({ ...gap({ sentence: 'Ben , bugün ___ .', answers: ['geldim'] }), before: { who: 'Ada', text: 'Ben ... yani , ne zaman ?', meaning: 'When?' } });

    assert.deepEqual([clean.type === 'gap' && clean.sentence, clean.before?.text], ['Ben, bugün ___.', 'Ben ... yani, ne zaman?']);
  });

  it('of a second mark at the end', () => {
    const clean = cleanItem(gap({ sentence: 'Piyano ___?', answers: ['çalabiliyor musun?', 'çalabilir misin'] }));

    assert.deepEqual([clean.type === 'gap' && clean.answers, clean.wrong[0]?.answer], [['çalabiliyor musun', 'çalabilir misin'], 'oturuyorum']);
  });

  it('and keeps the mark of an answer that is the end of the sentence', () => {
    const clean = cleanItem(gap({ sentence: 'Piyano ___', answers: ['çalabiliyor musun?'] }));

    assert.deepEqual(clean.type === 'gap' && clean.answers, ['çalabiliyor musun?']);
  });
});

describe('a sentence of the card', () => {
  it('loses the braces that a screen would show, and keeps its bars', () => {
    const draft = { ...PART, rule: { ...PART.rule, examples: [{ target: '{Ev|de|yim.}', meaning: 'I am at home.' }, ...PART.rule.examples] } };
    const items = PART.items.map((entry, at) => toOwnItem(newItemId(String(at)), entry));
    const dialogue = toOwnDialogue({ title: 'Home', setting: 'Two friends.', lines: [{ who: 'Ada', text: '{Ev|de| misin?}', meaning: 'Are you home?' }, { who: 'Can', text: 'Evet.', meaning: 'Yes.' }, { who: 'Ada', text: 'Tamam.', meaning: 'Fine.' }, { who: 'Can', text: 'Gel.', meaning: 'Come.' }] });

    assert.equal(toOwnPart({ number: 1, title: 'Home', goal: 'Say it.', draft, items })?.rule.examples[0]?.target, 'Ev|de|yim.');
    assert.equal(dialogue?.lines[0]?.text, 'Ev|de| misin?');
  });
});
