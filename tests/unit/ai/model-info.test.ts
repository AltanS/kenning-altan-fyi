/** What the page knows about a model, and which of several voices counts. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { startingCaps } from '#app/lib/ai/model/caps';
import { infoOf, type BundledModel, type KnownModel } from '#app/lib/ai/model/model-info';
import { connectionFrom, RefusedAddress } from '#app/lib/ai/model/new-connection';
import { dialectOf, priceForLimit, UNKNOWN_PRICE, type ConnectionDraft, type ModelInfo, type Probe } from '#app/lib/ai/model/port';
import { bundledModel } from '#app/lib/ai/model/prices';

const cloud = dialectOf('mistral');
const PRICE = { prompt: 1, completion: 2 };
const bundled: BundledModel = { name: 'Bundled', schema: 'json', effort: ['none', 'high'], contextTokens: 100, maxOutputTokens: 50, price: PRICE };
const listed: ModelInfo = { id: 'm', name: null, caps: { ...startingCaps(cloud), contextTokens: 80 }, capsFrom: 'default', price: null, priceFrom: 'unknown' };
const probe: Probe = { at: 0, schema: 'none', streams: false, thinkingOff: true, firstMs: 1, tokensPerSecond: 1, problem: null };

const about = (known: Partial<KnownModel>) => infoOf({ id: 'm', dialect: cloud, place: 'cloud', listed: null, bundled: null, probe: null, ...known });

describe('what is known about a model', () => {
  it('starts with the dialect, and no price is never zero', () => {
    const info = about({});
    assert.deepEqual([info.capsFrom, info.price, info.priceFrom], ['default', null, 'unknown']);
    assert.deepEqual(priceForLimit(info), UNKNOWN_PRICE);
    assert.deepEqual(info.caps, startingCaps(cloud));
  });

  it('comes from our list where the provider tells only a size', () => {
    const info = about({ listed, bundled });
    assert.deepEqual([info.name, info.capsFrom, info.priceFrom], ['Bundled', 'bundled', 'bundled']);
    assert.deepEqual([info.caps.contextTokens, info.caps.maxOutputTokens, info.caps.schema, info.caps.effort], [80, 50, 'json', ['none', 'high']]);
  });

  it('comes from the provider where it tells how to ask, also when that is "no thinking"', () => {
    const told: ModelInfo = { ...listed, name: 'Listed', caps: { ...listed.caps, schema: 'strict', effort: [] }, capsFrom: 'provider', price: { prompt: 3, completion: 4 }, priceFrom: 'provider' };
    const info = about({ listed: told, bundled });
    assert.deepEqual([info.name, info.capsFrom, info.caps.schema, info.caps.effort, info.price], ['Listed', 'provider', 'strict', [], { prompt: 3, completion: 4 }]);
  });

  it('is overruled by a test on this device', () => {
    const info = about({ listed, bundled, probe });
    assert.deepEqual([info.capsFrom, info.caps.schema, info.caps.canStream, info.caps.effort], ['probe', 'none', false, ['none', 'high']]);
    assert.deepEqual(about({ bundled, probe: { ...probe, thinkingOff: false } }).caps.effort, ['high']);
  });

  it('says whether the model can stop thinking, as far as anybody knows', () => {
    const thinks = (known: Partial<KnownModel>) => about(known).caps.alwaysThinks;
    assert.equal(thinks({}), undefined);
    assert.equal(thinks({ bundled }), false);
    assert.equal(thinks({ bundled: { ...bundled, effort: [] } }), false);
    assert.equal(thinks({ bundled: { ...bundled, effort: ['low', 'high'] } }), true);
    // It thinks, and the list has no value to stop it with.
    assert.equal(thinks({ bundled: { ...bundled, effort: null } }), true);
    assert.equal(thinks({ bundled, listed: { ...listed, capsFrom: 'provider', caps: { ...listed.caps, alwaysThinks: true } } }), true);
    assert.equal(thinks({ bundled, probe: { ...probe, thinkingOff: false } }), true);
    assert.equal(thinks({ bundled: { ...bundled, effort: ['low'] }, probe }), false);
  });

  it('is free at a local place, whatever a list says', () => {
    const info = about({ dialect: dialectOf('ollama'), place: 'this-computer', bundled });
    assert.deepEqual([info.price, info.priceFrom], [null, 'free']);
  });
});

describe('the bundled list', () => {
  it('has the two models that a course starts with, in dollars per token', () => {
    const sonnet = bundledModel({ provider: 'openrouter', id: 'anthropic/claude-sonnet-5.6' });
    assert.ok(sonnet?.price);
    assert.ok(sonnet.price.prompt > 1e-7 && sonnet.price.prompt < 1e-4);
    assert.ok(sonnet.price.completion > sonnet.price.prompt);
    const flash = bundledModel({ provider: 'openrouter', id: 'google/gemini-3.8-flash' });
    // It cannot be told not to think, and the limit of an answer depends on that.
    assert.deepEqual(flash?.effort, ['low', 'medium', 'high']);
  });

  it('knows no model of a local place', () => {
    assert.equal(bundledModel({ provider: 'ollama', id: 'gemma4:e4b' }), null);
  });
});

const from = (draft: ConnectionDraft) => connectionFrom(draft, { id: 'c1', addedAt: 5 });

describe('a new connection', () => {
  it('gets its place, its gate and its name from the address', () => {
    const seen = ([
      { provider: 'anthropic' },
      { provider: 'device' },
      { provider: 'ollama' },
      { provider: 'ollama', baseUrl: 'https://ollama.example.org/v1/?a=1#b' },
      { provider: 'custom', baseUrl: 'http://192.168.1.10:11434/v1' },
    ] satisfies ConnectionDraft[]).map((draft) => {
      const { place, target, baseUrl, label } = from(draft);
      return [place, target, baseUrl, label];
    });
    assert.deepEqual(seen, [
      ['cloud', 'anthropic', 'https://api.anthropic.com/v1', 'Anthropic'],
      ['device', null, null, 'This device'],
      ['this-computer', 'loopback:11434', 'http://localhost:11434/v1', 'Ollama on this computer'],
      ['address', 'https://ollama.example.org', 'https://ollama.example.org/v1', 'Ollama at ollama.example.org'],
      ['home-network', 'http://192.168.1.10:11434', 'http://192.168.1.10:11434/v1', '192.168.1.10:11434'],
    ]);
  });

  it('is refused for an address that no gate may reach', () => {
    const reasonOf = (baseUrl: string | undefined) => {
      try {
        from({ provider: 'custom', baseUrl });
        return null;
      } catch (error) {
        return error instanceof RefusedAddress ? error.reason : 'another error';
      }
    };
    const cases = [undefined, 'nas', 'http://ai.example.org/v1', 'http://[::1]:11434', 'ftp://nas/v1', 'https://me:secret@ai.example.org/v1'];
    assert.deepEqual(cases.map(reasonOf), ['not-an-address', 'not-an-address', 'public-http', 'ipv6-loopback', 'not-http', 'has-password']);
    assert.throws(() => from({ provider: 'openai', baseUrl: 'https://evil.example.org' }), /address of its own/u);
  });
});
