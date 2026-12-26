import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { browserLabel, reportText, type ReportFacts } from '#app/components/check/report';

const FACTS: ReportFacts = {
  build: 'v0.1.0',
  browser: {
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/142.0.0.0',
    platform: 'Linux',
    brands: [
      { brand: 'Chromium', version: '142' },
      { brand: 'Not_A Brand', version: '99' },
      { brand: 'Google Chrome', version: '142' },
    ],
  },
  capability: {
    tier: 'd',
    reason: 'laptop-cpu',
    webgpu: false,
    mobile: false,
    browserTranslator: true,
    isolated: true,
    cores: 16,
    memoryGB: 32,
    freeBytes: 5_000_000_000,
    persisted: false,
  },
  usedBytes: 120_000_000,
  packBytes: 100_000_000,
  persisted: false,
  voiceCounts: [{ lang: 'de', count: 2 }],
  pairs: [{ from: 'de', to: 'en', translator: 'bergamot', reason: 'browser-not-loaded', pack: 'here', packBytes: null }],
  test: { from: 'de', to: 'en', readyMs: 1234.4, times: [20.6, 13.2], engines: ['bergamot', 'bergamot'], failure: null, browserRefused: false, offer: null },
};

describe('reportText', () => {
  it('carries what a bug report needs', () => {
    const text = reportText(FACTS);

    assert.match(text, /browser: Google Chrome 142 on Linux/);
    assert.match(text, /language model: can run \(laptop-cpu\)/);
    assert.match(text, /de-en: bergamot \(browser-not-loaded\), pack here/);
    assert.match(text, /sentence ms: 21 13/);
  });

  it('keeps the whole user agent out', () => {
    assert.doesNotMatch(reportText(FACTS), /Mozilla|x86_64/);
  });

  it('says so when the test failed', () => {
    const failed = { ...FACTS, test: { from: 'de', to: 'en', readyMs: null, times: [], engines: [], failure: 'network', browserRefused: false, offer: null } } satisfies ReportFacts;

    assert.match(reportText(failed), /first answer after never[\s\S]*test failed: network/);
  });

  it('names a browser without brands from its user agent', () => {
    assert.equal(browserLabel({ userAgent: 'Gecko/20100101 Firefox/145.0', platform: '', brands: [] }), 'Firefox 145');
  });
});
