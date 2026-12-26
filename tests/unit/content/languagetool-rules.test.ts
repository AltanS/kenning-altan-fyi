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
});
