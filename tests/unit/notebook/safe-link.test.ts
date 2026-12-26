import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { httpsUrl } from '../../../app/components/notebook/safe-link.ts';
import { explanationSchema } from '../../../app/lib/llm/explain-schema.ts';

describe('httpsUrl', () => {
  it('refuses a javascript: address, which the answer schema lets through', () => {
    const url = 'javascript:alert(1)';
    const parsed = explanationSchema.safeParse({
      answer: 'a',
      terms: [{ term: 't', meaning: 'm', examples: [{ text: 'x', translation: 'y' }] }],
      contrasts: [],
      pitfalls: [],
      related: [],
      references: [{ title: 't', locator: 'l', url }],
    });
    assert.equal(parsed.success && parsed.data.references[0]?.url, url, 'the schema alone does not protect the link');
    assert.equal(httpsUrl(url), null);
  });

  it('keeps https and nothing else', () => {
    assert.equal(httpsUrl('https://www.duden.de/x'), 'https://www.duden.de/x');
    for (const value of ['JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'data:text/html,x', 'http://example.org', '//example.org', '/path', '', undefined]) {
      assert.equal(httpsUrl(value), null, String(value));
    }
  });

  it('is what the explanation renders its references through', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync(new URL('../../../app/components/explanation-body.tsx', import.meta.url), 'utf8');
    assert.match(source, /href=\{httpsUrl\(item\.url\)/);
    assert.doesNotMatch(source, /href=\{item\.url/);
  });
});
