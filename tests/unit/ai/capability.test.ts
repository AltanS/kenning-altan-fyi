import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  createCapabilityDetector,
  decideTier,
  readDeviceFacts,
  type DeviceEnv,
  type DeviceFacts,
  type DeviceNavigator,
  type GpuAdapterPort,
} from '#app/lib/ai/capability';
import type { DeviceTier, TierReason } from '#app/lib/ai/contracts';

const LAPTOP: DeviceFacts = {
  mobile: false,
  chromium: true,
  jspi: true,
  adapter: 'ok',
  isolated: true,
  cores: 8,
  memoryGB: 16,
  browserTranslator: true,
  freeBytes: null,
  persisted: false,
};

const CASES: { reason: TierReason; tier: DeviceTier; facts: Partial<DeviceFacts> }[] = [
  { reason: 'laptop', tier: 'c', facts: {} },
  { reason: 'laptop-cpu', tier: 'd', facts: { adapter: 'software' } },
  { reason: 'phone', tier: 'b', facts: { mobile: true, adapter: 'no-f16', memoryGB: 4 } },
  { reason: 'no-webgpu', tier: 'a', facts: { mobile: true, adapter: 'none-api' } },
  { reason: 'adapter-refused', tier: 'a', facts: { mobile: true, adapter: 'software' } },
  { reason: 'browser-not-tested', tier: 'a', facts: { jspi: false } },
  { reason: 'too-little-memory', tier: 'a', facts: { memoryGB: null } },
  { reason: 'not-isolated', tier: 'a', facts: { adapter: 'none-api', isolated: false } },
  { reason: 'too-few-cores', tier: 'a', facts: { adapter: 'refused', cores: 7 } },
];

describe('decideTier', () => {
  for (const { reason, tier, facts } of CASES) {
    it(`gives tier ${tier} with reason ${reason}`, () => {
      assert.deepEqual(decideTier({ ...LAPTOP, ...facts }), { tier, reason });
    });
  }

  it('does not need isolation or cores for the graphics chip', () => {
    assert.equal(decideTier({ ...LAPTOP, isolated: false, cores: 2 }).tier, 'c');
  });

  it('keeps a browser that is not Chromium, and 15 GB, off the model', () => {
    assert.equal(decideTier({ ...LAPTOP, chromium: false }).reason, 'browser-not-tested');
    assert.equal(decideTier({ ...LAPTOP, memoryGB: 15 }).reason, 'too-little-memory');
  });
});

const ADAPTER: GpuAdapterPort = { features: new Set(['shader-f16']) };

const NAVIGATOR: DeviceNavigator = {
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
  platform: 'Linux x86_64',
  maxTouchPoints: 0,
  hardwareConcurrency: 8,
  userAgentData: { mobile: false, brands: [{ brand: 'Chromium' }] },
  deviceMemory: 32,
  gpu: { requestAdapter: async () => ADAPTER },
  storage: { estimate: async () => ({ quota: 100, usage: 40 }), persisted: async () => true },
};

const never = <Value>(): Promise<Value> => new Promise(() => {});

function env(navigator: Partial<DeviceNavigator> = {}, wait: DeviceEnv['wait'] = never): DeviceEnv {
  return { navigator: { ...NAVIGATOR, ...navigator }, jspi: true, isolated: true, browserTranslator: false, wait };
}

describe('readDeviceFacts', () => {
  it('knows a phone or tablet by any of its signs', async () => {
    const signs: Partial<DeviceNavigator>[] = [
      { userAgentData: { mobile: true, brands: [] } },
      { platform: 'Android' },
      { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)' },
      { platform: 'MacIntel', maxTouchPoints: 5 },
    ];
    for (const sign of signs) assert.equal((await readDeviceFacts(env(sign))).mobile, true, JSON.stringify(sign));
    assert.equal((await readDeviceFacts(env({ platform: 'MacIntel' }))).mobile, false);
  });

  it('sorts the adapter', async () => {
    const answers = [
      { adapter: null, state: 'refused' },
      { adapter: { ...ADAPTER, isFallbackAdapter: true }, state: 'software' },
      { adapter: { ...ADAPTER, info: { architecture: 'swiftshader' } }, state: 'software' },
      { adapter: { features: new Set<string>() }, state: 'no-f16' },
      { adapter: ADAPTER, state: 'ok' },
    ];
    for (const { adapter, state } of answers) {
      const facts = await readDeviceFacts(env({ gpu: { requestAdapter: async () => adapter } }));
      assert.equal(facts.adapter, state);
    }
    assert.equal((await readDeviceFacts(env({ gpu: undefined }))).adapter, 'none-api');
  });

  it('gives an adapter that does not answer 3 seconds', async () => {
    const waited: number[] = [];
    const facts = await readDeviceFacts(env({ gpu: { requestAdapter: never } }, async (ms) => void waited.push(ms)));
    assert.equal(facts.adapter, 'refused');
    assert.deepEqual(waited, [3000]);
  });

  it('reads free space and says null when the browser does not', async () => {
    assert.equal((await readDeviceFacts(env())).freeBytes, 60);
    const silent = await readDeviceFacts(env({ storage: undefined, deviceMemory: undefined }));
    assert.equal(silent.freeBytes, null);
    assert.equal(silent.memoryGB, null);
    assert.equal(silent.persisted, false);
  });
});

describe('createCapabilityDetector', () => {
  it('reads once and remembers', async () => {
    let reads = 0;
    const detect = createCapabilityDetector(() => {
      reads += 1;
      return env();
    });
    const [first, second] = await Promise.all([detect(), detect()]);
    assert.equal(first, second);
    assert.equal(reads, 1);
    assert.equal(first.tier, 'c');
    assert.equal(first.webgpu, true);
  });
});
