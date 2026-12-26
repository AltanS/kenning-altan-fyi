/** What the first course showed: other accepted answers, German noun forms, surnames. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ExerciseItem, Unit } from '../../../app/lib/tutor/types.ts';
import { concept, messages, outcomesOf, readUnit, writeTree } from './harness.ts';

const base = readUnit('de');
const withItems = (items: ExerciseItem[]): Unit => ({ ...base, items });
const words = (list: ReturnType<typeof concept>[]) => ({ 'words.json': JSON.stringify(list) });

describe('the vocabulary of an item', () => {
  it('is that of the first accepted answer, not of the others, and names with a surname count', async () => {
    const item: ExerciseItem = { id: 'v', type: 'translate', gloss: { en: 'x' }, accepted: ['Frau Keller geht.', 'Frau Keller geht heim.'], wrong: [] };
    const extra = { ...words([concept('frau', {}, {})]), 'names.json': JSON.stringify(['Keller']), 'function-words.json': JSON.stringify({ de: ['Frau', 'geht'] }) };
    const found = messages(await outcomesOf(writeTree(withItems([item]), extra)), 'vocabulary');
    assert.ok(!found.some((message) => message.startsWith('v:')), found.join('\n'));
    const first: ExerciseItem = { ...item, accepted: ['Frau Keller geht heim.'] };
    assert.ok(messages(await outcomesOf(writeTree(withItems([first]), extra)), 'vocabulary').includes('v: not known for this unit: heim'));
  });
});

const form = (slot: string, key: string): ExerciseItem => ({ id: slot, type: 'form', gloss: { en: 'x' }, lemma: 'Bruder', slot, accepted: [key], wrong: [] });

describe('a German noun form', () => {
  const brother = concept('brother', { de: { lemma: 'der Bruder', forms: { pl: 'Brüder' } } }, { pos: 'noun' });

  it('ignores the article in the lemma and takes the lemma for an unlisted accusative or dative', async () => {
    const found = messages(await outcomesOf(writeTree(withItems([form('acc.sg', 'einen Bruder'), form('dat.sg', 'Brudern'), form('pl', 'Brüder')]), words([brother]))), 'forms');
    assert.deepEqual(found, ['dat.sg: the key is not Bruder, the dat.sg form of Bruder']);
  });
});
