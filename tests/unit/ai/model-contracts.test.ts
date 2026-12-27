/** The seven contracts of the model layer used together, and a run of their pure rules. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { DeviceTier } from '#app/lib/ai/contracts';
import { DEVICE_MODELS, modelIdOf, offersFor, pickInstalled } from '#app/lib/ai/lm/device-models';
import { doorPolicy, gatePolicy, gateTargetOf, MAKER_POLICY, type TypedTarget } from '#app/lib/ai/model/gate-rpc';
import { BACKOFF, dialectOf, DIALECTS, isLocal, NO_USAGE, PROVIDER_IDS, priceForLimit, UNKNOWN_PRICE, waitBefore, type AskResult } from '#app/lib/ai/model/port';
import { ASK_TABLE, infoLine, isWithinLimits, MODEL_CLASSES, rowOf, styleOf, TUTOR_MOVES, type TestResult } from '#app/lib/ai/tutor/ask-table';
import { packContext, whereOf, type LearnerCard } from '#app/lib/ai/tutor/contracts';
import { makerAnswerOf } from '#app/lib/own-course/maker-port';

const typed = (address: string): TypedTarget => {
  const { protocol, hostname, port, origin } = new URL(address);
  return gateTargetOf({ protocol, hostname, port, origin });
};

const policyFor = (sources: string): string => `default-src 'none'; script-src 'self'; connect-src ${sources}`;

const cloudWait = (attempt: number, retryAfterMs: number | null = null): number => waitBefore(BACKOFF.cloud, { attempt, retryAfterMs, random: 0.5 });

const offersOf = (tier: DeviceTier, memoryGB: number): string[] => offersFor({ tier, memoryGB }).map(({ packId, kind }) => `${packId} ${kind}`);

describe('the policy of a gate', () => {
  it('names the one address of its target', () => {
    assert.equal(gatePolicy('anthropic'), policyFor('https://api.anthropic.com'));
    assert.equal(gatePolicy('loopback:11434'), policyFor('http://localhost:11434 http://127.0.0.1:11434'));
    assert.equal(gatePolicy('https://ai.home.example:8443'), policyFor('https://ai.home.example:8443'));
    assert.doesNotMatch(MAKER_POLICY, /connect-src/);
  });

  const BAD_GATES = ['', 'evil', 'https://', 'https://*', 'https://a b', "https://a';", 'https://a.com/path', 'https://a.com?x', 'https://user@a.com', 'https://A.com', 'http://192.168.1.10:11434', 'loopback:0', 'loopback:99999', 'loopback:11434 https://evil.com', 'https://a.com https://evil.com', 'https://a.com;script-src *', 'https://localhost', 'toString', '__proto__'];
  for (const target of BAD_GATES) it(`is refused to "${target}"`, () => assert.equal(gatePolicy(target), null));

  it('lets a door reach one private address', () => {
    assert.match(doorPolicy('http://192.168.1.10:11434') ?? '', /connect-src http:\/\/192\.168\.1\.10:11434;/);
    assert.match(doorPolicy('loopback:11434') ?? '', /connect-src http:\/\/localhost:11434 http:\/\/127\.0\.0\.1:11434;/);
    for (const target of ['http://nas:11434', 'http://ollama.local:11434', 'http://100.64.0.5:11434']) assert.notEqual(doorPolicy(target), null, target);
  });

  const BAD_DOORS = ['http://8.8.8.8', 'http://example.com', 'https://192.168.1.10', 'http://localhost:11434', 'http://127.0.0.1:11434', 'http://192.168.1.10:11434/v1', 'http://172.32.0.1', 'http://100.128.0.1'];
  for (const target of BAD_DOORS) it(`is refused to a door for "${target}"`, () => assert.equal(doorPolicy(target), null));

  it('follows from the address that the learner typed', () => {
    assert.deepEqual(typed('http://localhost:11434/v1'), { target: 'loopback:11434', kind: 'gate' });
    assert.deepEqual(typed('http://127.0.0.1:1234/v1'), { target: 'loopback:1234', kind: 'gate' });
    assert.deepEqual(typed('http://localhost/v1'), { target: 'loopback:80', kind: 'gate' });
    assert.deepEqual(typed('https://ollama.tail1234.ts.net/v1'), { target: 'https://ollama.tail1234.ts.net', kind: 'gate' });
    assert.deepEqual(typed('http://192.168.1.10:11434/v1'), { target: 'http://192.168.1.10:11434', kind: 'door' });
    assert.deepEqual(typed('http://[::1]:11434/v1'), { refused: 'ipv6-loopback' });
    assert.deepEqual(typed('http://example.com/v1'), { refused: 'public-http' });
    assert.deepEqual(typed('ftp://example.com/'), { refused: 'not-http' });
  });
});

describe('the providers', () => {
  it('have one dialect each', () => {
    assert.deepEqual(DIALECTS.map((dialect) => dialect.provider).toSorted(), PROVIDER_IDS.toSorted());
    assert.deepEqual(dialectOf('google').badKeyStatus, [400]);
    assert.equal(dialectOf('openai').errorsReadable, false);
  });

  it('call a typed address not local', () => {
    assert.deepEqual([isLocal(dialectOf('ollama').place), isLocal(dialectOf('custom').place)], [true, false]);
  });

  it('count an unknown price as a dear one, and a local place as free', () => {
    assert.equal(priceForLimit({ price: null, priceFrom: 'unknown' }), UNKNOWN_PRICE);
    assert.equal(priceForLimit({ price: null, priceFrom: 'free' }).completion, 0);
  });

  it('are asked again after 2 and 6 seconds, and after at most a minute', () => {
    assert.deepEqual([cloudWait(2), cloudWait(3), cloudWait(2, 600_000)], [2000, 6000, 60_000]);
  });
});

describe('the way of asking', () => {
  it('offers every move to every class, with room for an answer', () => {
    for (const move of TUTOR_MOVES) {
      for (const cls of MODEL_CLASSES) {
        const { offered, maxTokens } = ASK_TABLE[move][cls];
        assert.deepEqual([offered, maxTokens > 0], [true, true], `${move} ${cls}`);
      }
    }
  });

  it('finds the family and the class of a model by its id', () => {
    const rows = [
      ['gemma-4-E4B-it-gpu@06ae3ca3', 'device', 'gemma-4-e4b', 'small'],
      ['gemma4:e4b-it-qat', 'this-computer', 'gemma-4-e4b', 'small'],
      ['google/gemma-4-31b-it', 'cloud', 'gemma-4-large', 'middle'],
      ['gemini-nano', 'browser', 'browser-built-in', 'small'],
      ['google/gemini-3.8-flash', 'cloud', 'gemini-flash', 'middle'],
      ['mistralai/mistral-5-flash', 'cloud', 'mistral-flash', 'middle'],
      ['mistralai/ministral-8b-2512', 'cloud', 'ministral-3', 'small'],
      ['some-new-model', 'cloud', 'unknown', 'middle'],
      ['some-new-model', 'this-computer', 'unknown', 'small'],
    ] as const;
    for (const [model, place, family, cls] of rows) {
      const row = rowOf(model, place);
      assert.deepEqual([row.family, row.cls], [family, cls], model);
    }
  });

  it('asks each class in its own way, and the learner may choose the class', () => {
    const local = { model: 'gemma4:e4b', place: 'this-computer' } as const;
    assert.equal(styleOf('corrections', local).format, 'lines');
    assert.equal(styleOf('corrections', { ...local, override: 'capable' }).format, 'json');
    assert.equal(styleOf('talk-scene', { model: 'anthropic/claude-sonnet-5.6', place: 'cloud' }).factsAgain, false);
    assert.equal(styleOf('talk-scene', { model: 'google/gemini-3.8-flash', place: 'cloud' }).factsAgain, true);
    assert.equal(styleOf('talk-scene', { model: 'gemma-4-E4B-it-gpu@06ae3ca3', place: 'device' }).way, 'guided');
  });

  it('says "weak" for a run over the limits, and "untested" for another way of asking', () => {
    const result: TestResult = { family: 'gemma-4-e4b', modelId: 'gemma-4-E4B-it-web@3904d826', via: 'bench', move: 'talk-scene', lang: 'de', source: null, samples: 216, wrong: 7, misfit: 66, askHash: 'h', itemsHash: 'i', judges: ['a', 'b'], readBy: '', readAt: '' };
    const line = (askHash: string): string => infoLine({ results: [result], family: 'gemma-4-e4b', move: 'talk-scene', lang: 'de', askHash }).standing;
    assert.deepEqual([isWithinLimits(result), line('h'), line('other')], [false, 'weak', 'untested']);
  });
});

describe('the model files of a device', () => {
  it('are offered by what the device can run', () => {
    assert.deepEqual(offersOf('c', 32), ['lm-gemma-4-e4b-gpu first', 'lm-gemma-4-12b-gpu bigger']);
    assert.deepEqual(offersOf('c', 16), ['lm-gemma-4-e4b-gpu first', 'lm-gemma-4-12b-gpu try']);
    assert.deepEqual(offersOf('d', 16), ['lm-gemma-4-e4b-gguf first']);
    assert.deepEqual(offersOf('b', 8), ['lm-gemma-4-e2b-gpu try']);
    assert.deepEqual(offersOf('a', 8), []);
  });

  it('are named by file and hash, and the next one steps in for a file that failed', () => {
    const e4b = DEVICE_MODELS.find((model) => model.packId === 'lm-gemma-4-e4b-gpu');
    assert.equal(e4b && modelIdOf(e4b), 'gemma-4-E4B-it-gpu@06ae3ca3');
    const installed = ['lm-gemma-4-e4b-web', 'lm-gemma-4-12b-gpu'];
    assert.equal(pickInstalled({ installed, chosen: null, failed: [] })?.packId, 'lm-gemma-4-12b-gpu');
    assert.equal(pickInstalled({ installed, chosen: null, failed: ['lm-gemma-4-12b-gpu'] })?.packId, 'lm-gemma-4-e4b-web');
  });
});

describe('what one call of the course maker counts for', () => {
  const PRICE = { prompt: 1e-6, completion: 2e-6 };

  it('is paid for a cut answer, which the run still reads', () => {
    const cut: AskResult = { ok: true, text: '{', finish: 'length', usage: { inputTokens: 1000, outputTokens: 2000, usd: null, usdFrom: 'computed' }, schemaLevel: 'strict', model: 'm', ms: { first: 1, total: 2 } };
    assert.deepEqual(makerAnswerOf(cut, { price: PRICE, reservedUsd: 1 }), { ok: true, text: '{', usd: 0.005, isUsdExact: false, isCut: true });
  });

  it('is the worst case for a lost call, which waits for the learner', () => {
    const lost: AskResult = { ok: false, problem: 'unreachable', usage: NO_USAGE, retryAfterMs: 3000, mayHaveRun: true };
    assert.deepEqual(makerAnswerOf(lost, { price: PRICE, reservedUsd: 0.4 }), { ok: false, problem: 'unreachable', usd: 0.4, retryAfterMs: null });
  });

  it('is nothing for a refusal before any work', () => {
    const busy: AskResult = { ok: false, problem: 'rate-limited', usage: NO_USAGE, retryAfterMs: 2000, mayHaveRun: false };
    assert.equal(makerAnswerOf(busy, { price: PRICE, reservedUsd: 0.4 }).usd, 0);
  });
});

describe('what the tutor knows and says', () => {
  it('keeps the heaviest lines of the learner card, in their order', () => {
    const card: LearnerCard = {
      lang: 'tr',
      explainIn: 'en',
      level: 'A2',
      lines: [
        { kind: 'level', text: 'Level A2.', weight: 90 },
        { kind: 'word', text: 'New words: durak, bilet, kalabalik.', weight: 40 },
        { kind: 'miss', text: 'Missed this week: -e after gitmek (3 times).', weight: 70 },
        { kind: 'anchor', text: 'The word: durak, "stop".', weight: 100 },
      ],
    };
    assert.deepEqual(packContext(card, 30), ['Level A2.', 'Missed this week: -e after gitmek (3 times).', 'The word: durak, "stop".']);
  });

  it('names who gets the words, and nobody for a model of the device', () => {
    assert.deepEqual(whereOf({ place: 'cloud', name: 'OpenRouter', maker: 'Anthropic' }), { key: 'where.to-provider', names: ['OpenRouter', 'Anthropic'] });
    assert.deepEqual(whereOf({ place: 'cloud', name: 'Anthropic', maker: null }), { key: 'where.to-provider', names: ['Anthropic'] });
    assert.deepEqual(whereOf({ place: 'device', name: 'x', maker: null }), { key: 'where.on-device', names: [] });
  });
});
