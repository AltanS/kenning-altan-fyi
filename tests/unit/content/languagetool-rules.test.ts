/** Which LanguageTool matches count. All sentences of a language are checked as one text. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { checkLanguageTool, type LanguageTool } from '../../../scripts/content/checks/languagetool.ts';
import { loadCorpus } from '../../../scripts/content/load.ts';
import type { Finding } from '../../../scripts/content/report.ts';
import { readUnit, writeTree } from './harness.ts';

describe('the LanguageTool check', () => {
  it('leaves out a rule that compares spellings across sentences, and keeps the others', () => {
    const corpus = loadCorpus(writeTree(readUnit('de')));
    const found = (rule: string): number => {
      const tool: LanguageTool = () => [{ offset: 0, length: 1, message: 'm', rule, issueType: 'misspelling' }];
      const findings: Finding[] = [];
      checkLanguageTool(corpus, [], tool, findings);
      return findings.length;
    };
    assert.equal(found('DE_WORD_COHERENCY'), 0);
    assert.equal(found('DE_AGREEMENT'), 1);
  });

  it('accepts British spelling, for which the British variant only offers the Oxford one', () => {
    const other = [{ text: 'x' }];
    const phrase = { id: 'sorry', topic: 'people', texts: { en: [{ text: 'I apologise.' }], de: other, tr: other, es: other } };
    const corpus = loadCorpus(writeTree(readUnit('tr'), { 'phrases/first.json': JSON.stringify([phrase]) }));
    assert.deepEqual(corpus.findings, []);
    const found = (british: string): number => {
      const rules = new Map([['en-US', 'MORFOLOGIK_RULE_EN_US'], ['en-GB', british]]);
      const tool: LanguageTool = (code) =>
        rules.has(code) ? [{ offset: 0, length: 1, message: 'm', rule: rules.get(code) ?? '', issueType: 'misspelling' }] : [];
      const findings: Finding[] = [];
      checkLanguageTool(corpus, [], tool, findings);
      return findings.length;
    };
    assert.equal(found('OXFORD_SPELLING_Z_NOT_S'), 0);
    assert.equal(found('MORFOLOGIK_RULE_EN_GB'), 1);
  });
});
