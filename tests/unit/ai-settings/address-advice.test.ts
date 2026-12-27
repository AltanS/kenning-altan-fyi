/** What the sheet says about an address while the learner types, and the setting of each program. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { adviseAddress, LOCAL_PROGRAMS, localBaseUrl, settingOf, usualAddress } from '#app/components/settings/ai-address';
import { CHROME, SAFARI } from '../../support/fake-ai-services';

const advise = (typed: string, { hasKey = false, browser = CHROME } = {}) => adviseAddress({ typed, hasKey, browser });

describe('an address that the learner types', () => {
  it('is not called wrong before it is finished', () => {
    for (const typed of ['', 'h', 'http', 'https:/', 'https://', 'http://192.16', 'http://192.168.1']) {
      const { words, isBad, baseUrl } = advise(typed);
      assert.deepEqual([words?.key, isBad, baseUrl], ['address.hint', false, null], typed);
    }
  });

  it('goes to a server with https, and the learner reads where', () => {
    const advice = advise(' https://ai.example.org ');
    assert.deepEqual([advice.words, advice.baseUrl, advice.goesTo], [null, 'https://ai.example.org/v1', 'ai.example.org']);
    assert.equal(advise('https://ai.example.org/openai/v1/').baseUrl, 'https://ai.example.org/openai/v1');
  });

  it('gives no button where it cannot work', () => {
    const cases = [
      ['http://ai.example.org', CHROME, 'address.noHttps', true],
      ['not an address', CHROME, 'address.notAnAddress', true],
      ['ftp://ai.example.org', CHROME, 'address.notAnAddress', true],
      ['http://[::1]:8080', CHROME, 'address.ipv6', true],
      ['http://192.168.1.10:8080', SAFARI, 'address.homeBrowser', false],
      ['http://localhost:8080', SAFARI, 'local.safari', false],
    ] as const;
    for (const [typed, browser, key, isBad] of cases) {
      const advice = advise(typed, { browser });
      assert.deepEqual([advice.words?.key, advice.isWarning, advice.isBad, advice.baseUrl], [key, true, isBad, null], typed);
    }
  });

  it('says that a home address is not protected, and refuses to send a key there', () => {
    const plain = advise('http://192.168.1.10:8080');
    assert.deepEqual([plain.words?.key, plain.isWarning, plain.baseUrl], ['address.home', false, 'http://192.168.1.10:8080/v1']);
    const withKey = advise('http://192.168.1.10:8080', { hasKey: true });
    assert.deepEqual([withKey.words?.key, withKey.isAboutKey, withKey.baseUrl], ['address.homeKey', true, null]);
  });

  it('takes an address of this computer too', () => {
    assert.deepEqual(advise('http://localhost:8080').words, { key: 'address.thisComputer' });
  });
});

describe('a program on this computer', () => {
  it('has the address that the learner knows, without the path of the interface', () => {
    assert.equal(usualAddress('ollama'), 'http://localhost:11434');
    assert.equal(usualAddress('custom'), '');
    for (const program of LOCAL_PROGRAMS.filter((one) => one !== 'custom')) {
      assert.equal(localBaseUrl(usualAddress(program)), usualAddress(program) + '/v1', program);
    }
  });

  it('is told apart from a server somewhere else', () => {
    for (const typed of ['http://192.168.1.10:8080', 'https://ai.example.org', '', 'localhost']) assert.equal(localBaseUrl(typed), null, typed);
    assert.equal(localBaseUrl('http://127.0.0.1:9000/api/v1/'), 'http://127.0.0.1:9000/api/v1');
  });

  it('names this site in the line to copy', () => {
    const origin = 'https://learn.example.org';
    assert.equal(settingOf('ollama', origin).line, 'OLLAMA_ORIGINS=https://learn.example.org');
    assert.equal(settingOf('vllm', origin).line, `--allowed-origins '["https://learn.example.org"]'`);
    assert.equal(settingOf('jan', origin).line, null);
  });
});
