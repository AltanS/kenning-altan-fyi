/** The item mix, the four items per tag, the word list rules: each message must say what to change. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseCurriculum } from '../../../scripts/content/curriculum.ts';
import { formatList } from '../../../scripts/content/list.ts';
import { loadCorpus } from '../../../scripts/content/load.ts';
import { concept, messages, outcomesOf, readUnit, writeTree } from './harness.ts';

describe('the curriculum', () => {
  it('gives the item types and the error tags of a unit', () => {
    const plan = parseCurriculum(`# x

### tr.a1.01 Ev

- **Level** A1. **Needs** none. **Items** form (pl.*), choose, gap. Never translate.
- **Errors**
  - \`tr.harmony.two\`: a
  - \`tr.plural.after-number\` (home: tr.a1.01): b
- **From** English: c
`).get('tr.a1.01');
    assert.deepEqual(plan, { types: ['choose', 'gap', 'form'], tags: ['tr.harmony.two', 'tr.plural.after-number'] });
  });
});

describe('the mix of a unit', () => {
  it('says how many items of a type to add or to drop', async () => {
    const unit = readUnit('tr');
    const translate = unit.items.findIndex((item) => item.type === 'translate');
    const gap = unit.items.find((item) => item.type === 'gap');
    assert.ok(gap);
    unit.items.splice(translate, 1, { ...gap, id: 'tr.a1.05.extra' });
    const found = messages(await outcomesOf(writeTree(unit)), 'schema');
    assert.ok(found.some((message) => message.includes('4 translate items, at least 5 are needed: add 1')), found.join('\n'));
    assert.ok(found.some((message) => message.includes('12 gap items, at most 11 are allowed: drop or change 1')));
  });

  it('wants each curriculum tag as a wrong answer in four items', async () => {
    const unit = readUnit('tr');
    let kept = 0;
    for (const item of unit.items) {
      item.wrong = item.wrong.filter((entry) => entry.tag !== 'tr.buffer.y' || (kept += 1) <= 2);
    }
    const found = messages(await outcomesOf(writeTree(unit)), 'schema');
    assert.ok(found.some((message) => message.startsWith('tr.buffer.y: named as a wrong answer in 2 items') && message.includes('2 more items')), found.join('\n'));
  });
});

describe('the word list rules', () => {
  const broken = concept('dog', { de: { lemma: 'Hund', forms: { pl: 'Hunde' } } }, {
    pos: 'noun',
    example: { en: 'A dog sees a dog.', de: 'Der Hund ist hier.', es: 'El perro.', tr: 'Köpek burada.' },
    exampleForm: { en: 'dog', de: 'Hunde', es: 'perro', tr: 'Köpek' },
  });

  it('wants the example form exactly once and every needed form', async () => {
    const found = messages(await outcomesOf(writeTree(readUnit('tr'), { 'words.json': JSON.stringify([broken]) })), 'schema');
    assert.ok(found.some((message) => message.includes('exampleForm.en "dog" stands 2 times')), found.join('\n'));
    assert.ok(found.some((message) => message.includes('exampleForm.de "Hunde" stands 0 times')));
    assert.ok(found.some((message) => message.includes('words.de.forms of this noun lacks: dat.pl')));
    assert.ok(!found.some((message) => message.includes('exampleForm.es')));
  });
});

describe('content list', () => {
  it('says which parts stay hidden and what is missing', () => {
    const lines = formatList(loadCorpus(writeTree(readUnit('tr'))));
    assert.ok(lines.includes('  course    HIDDEN: 1 of 8 units with 16 items or more (12 planned), add 7'), lines.join('\n'));
    assert.ok(lines.includes('  lexicon   HIDDEN: 0 of 800 concepts (1500 planned), add 800, 0 of 6 topics (12 planned), add 6'));
  });
});
