/** Which words of a suggestion are in ink, and which suggestion can be practised. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { inkChanges, practiceWord } from '#app/components/practice/talk/changed-words';

const inked = (line: string, words: string[]) =>
  inkChanges(line, words)
    .map(({ text, inked: isInk }) => (isInk ? `[${text}]` : text))
    .join('');

describe('the ink of a suggestion', () => {
  it('marks each changed word in its place and loses no letter', () => {
    assert.equal(
      inked('Ich bin mit meinem Bruder in den Park gegangen.', ['meinem', 'in den']),
      'Ich bin mit [meinem] Bruder [in den] Park gegangen.',
    );
  });

  it('finds whole words only', () => {
    assert.equal(inked('Algún día trabajo en un café.', ['un']), 'Algún día trabajo en [un] café.');
    assert.equal(inked('Bugün okulda kaldım.', ['okul']), 'Bugün okulda kaldım.');
  });

  it('leaves a line as it is when a word was only added', () => {
    assert.equal(inked('Ich gehe Park.', ['']), 'Ich gehe Park.');
  });
});

describe('"Practise this"', () => {
  const better = 'Meine Mutter hat ihn gebacken.';

  it('is there for one changed word, named without its full stop', () => {
    assert.equal(practiceWord({ better, changed: [{ from: 'gebackt.', to: 'gebacken.' }] }), 'gebacken');
    assert.equal(practiceWord({ better, changed: [{ from: '', to: 'ihn' }] }), 'ihn');
  });

  it('is not there for two changes, for two words, for a word that only went away, and for a long line', () => {
    const one = { from: 'gebackt', to: 'gebacken' };
    assert.equal(practiceWord({ better, changed: [one, { from: 'ihm', to: 'ihn' }] }), null);
    assert.equal(practiceWord({ better, changed: [{ from: 'ich fahre', to: 'fahre ich' }] }), null);
    assert.equal(practiceWord({ better, changed: [{ from: 'sehr', to: '' }] }), null);
    assert.equal(practiceWord({ better, changed: [] }), null);
    assert.equal(practiceWord({ better: `${'sehr '.repeat(14)}gebacken`, changed: [one] }), null);
  });
});
