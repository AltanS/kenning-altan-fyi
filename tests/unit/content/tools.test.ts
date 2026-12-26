/** How the checks use Zemberek, LanguageTool and the word list, with fakes, and once with the real jar. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { loadCorpus } from '../../../scripts/content/load.ts';
import { isGreen, passedChecks, writeChecks } from '../../../scripts/content/results.ts';
import { runChecks, type Tools } from '../../../scripts/content/run.ts';
import { jarPath, zemberek, ToolMissing } from '../../../scripts/content/zemberek/runner.ts';
import { concept, messages, NO_TOOLS, outcomesOf, readUnit, writeTree } from './harness.ts';

/** Reads every word, and knows no case ending. */
const DEAF: Tools = {
  ...NO_TOOLS,
  morphology: {
    analyse: (words) => new Map(words.map((word) => [word, word === 'gidiyorum' ? [] : [{ lemma: 'x', pos: 'Noun', morphemes: 'Noun,A3sg' }]])),
    generate: (requests) => requests.map(() => ['okula']),
  },
};

describe('a tool that is missing', () => {
  it('is never a pass, and the run is not green', async () => {
    const result = await runChecks(loadCorpus(writeTree(readUnit('tr'))), NO_TOOLS);
    const skipped = result.outcomes.filter((outcome) => outcome.status === 'not-run').map((outcome) => outcome.check);
    assert.deepEqual(skipped, ['forms', 'vocabulary', 'zemberek', 'blind2']);
    assert.equal(isGreen(result, false), false);
  });

  it('for LanguageTool is reported the same way', async () => {
    const tools: Tools = {
      ...NO_TOOLS,
      languageTool: () => {
        throw new ToolMissing('not installed');
      },
    };
    const outcomes = await outcomesOf(writeTree(readUnit('de')), tools);
    assert.equal(outcomes.find((outcome) => outcome.check === 'languagetool')?.status, 'not-run');
  });
});

describe('Turkish through the morphology port', () => {
  it('rejects a word it cannot read and a key it cannot derive, and says what it builds', async () => {
    const outcomes = await outcomesOf(writeTree(readUnit('tr')), DEAF);
    assert.ok(messages(outcomes, 'zemberek').some((message) => message.includes('cannot read "gidiyorum"')));
    assert.ok(messages(outcomes, 'forms').some((message) => message.includes('Zemberek builds okula')));
  });
});

describe('LanguageTool', () => {
  it('puts a match on the sentence it came from, and ignores style', async () => {
    const tools: Tools = {
      ...NO_TOOLS,
      languageTool: (_code, text) => [
        { offset: text.indexOf('\n\n') + 2, length: 3, message: 'planted', rule: 'R', issueType: 'grammar' },
        { offset: 0, length: 3, message: 'colloquial', rule: 'S', issueType: 'style' },
      ],
    };
    const found = messages(await outcomesOf(writeTree(readUnit('de')), tools), 'languagetool');
    assert.equal(found.length, 1);
    assert.match(found[0] ?? '', /planted/u);
  });
});

describe('the word list and the lemmas', () => {
  it('takes any form of a listed word, and keeps a word without a listed lemma', async () => {
    const unit = readUnit('de');
    const tree = writeTree(unit, { 'words.json': JSON.stringify([concept('x', {})]) });
    const found = async (lemmas: string[]) => messages(await outcomesOf(tree, { ...NO_TOOLS, tagger: (_code, words) => words.map(() => lemmas) }), 'vocabulary');
    assert.deepEqual(await found(['x']), []);
    assert.ok((await found(['y'])).some((message) => message.includes('not known for this unit')));
  });
});

describe('the word list', () => {
  const word = { lemma: 'x', forms: {} };
  const noun = {
    id: 'x', topic: 'home', band: 1, pos: 'noun',
    words: { en: word, de: word, es: word, tr: word },
    example: { en: 'x', de: 'x', es: 'x', tr: 'x' },
    exampleForm: { en: 'x', de: 'x', es: 'x', tr: 'x' },
  };

  it('rejects a sentence with a word that is not known for the unit', async () => {
    const outcomes = await outcomesOf(writeTree(readUnit('de'), { 'words.json': JSON.stringify([noun]) }));
    assert.ok(messages(outcomes, 'vocabulary').some((message) => message.includes('not known for this unit')));
  });

  it('is not proved without it, and the unit file does not say it was', async () => {
    const directory = writeTree(readUnit('tr'));
    const corpus = loadCorpus(directory);
    const result = await runChecks(corpus, { ...DEAF, morphology: { analyse: (words) => new Map(words.map((w) => [w, []])), generate: () => [] } });
    const [unit] = corpus.units;
    assert.ok(unit);
    assert.deepEqual(passedChecks(result, unit), ['schema', 'keys']);
    writeChecks(result, corpus);
    assert.match(readFileSync(join(directory, 'tr.a1.05.json'), 'utf8'), /"checks": \["schema", "keys"\]/u);
  });
});

const hasZemberek = existsSync(jarPath()) && spawnSync('java', ['-version']).status === 0;

describe('the real Zemberek', { skip: hasZemberek ? false : 'no java or no jar on this machine' }, () => {
  it('reads right Turkish forms and refuses wrong harmony', () => {
    const analyses = zemberek.analyse(['okula', "Ankara'ya", 'kitapler', 'parkda']);
    assert.deepEqual(analyses.get('okula'), [{ lemma: 'okul', pos: 'Noun', morphemes: 'Noun,A3sg,Dat' }]);
    assert.ok((analyses.get("Ankara'ya")?.length ?? 0) > 0);
    assert.deepEqual([analyses.get('kitapler'), analyses.get('parkda')], [[], []]);
    assert.deepEqual(zemberek.generate([{ lemma: 'okul', morphemes: 'Noun,A3sg,Dat' }]), [['okula']]);
  });
});
