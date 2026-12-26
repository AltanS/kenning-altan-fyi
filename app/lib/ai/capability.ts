/**
 * Which tier this device has. Read once per page, and no engine is loaded to find out (design 8).
 * `decideTier` is pure. `readDeviceFacts` takes the browser as an argument, so node:test can run both.
 */
import type { Capability, DetectCapability, DeviceTier, TierReason } from '#app/lib/ai/contracts';

export type AdapterState = 'none-api' | 'refused' | 'software' | 'no-f16' | 'ok';

export interface DeviceFacts {
  mobile: boolean;
  chromium: boolean;
  /** WebAssembly can suspend, which the model runtimes need. */
  jspi: boolean;
  adapter: AdapterState;
  isolated: boolean;
  cores: number;
  memoryGB: number | null;
  browserTranslator: boolean;
  freeBytes: number | null;
  persisted: boolean;
}

export interface TierDecision {
  tier: DeviceTier;
  reason: TierReason;
}

export interface GpuAdapterPort {
  readonly features: { has(name: string): boolean };
  /** Older Chrome has the flag on the adapter, newer Chrome on its info. */
  readonly isFallbackAdapter?: boolean;
  readonly info?: { readonly architecture?: string; readonly isFallbackAdapter?: boolean };
}

export interface DeviceNavigator {
  readonly userAgent: string;
  readonly platform: string;
  readonly maxTouchPoints: number;
  readonly hardwareConcurrency: number;
  readonly userAgentData?: { readonly mobile: boolean; readonly brands: readonly { readonly brand: string }[] };
  readonly deviceMemory?: number;
  readonly gpu?: { requestAdapter(): Promise<GpuAdapterPort | null> };
  readonly storage?: {
    estimate(): Promise<{ quota?: number; usage?: number }>;
    persisted(): Promise<boolean>;
  };
}

export interface DeviceEnv {
  navigator: DeviceNavigator;
  jspi: boolean;
  isolated: boolean;
  browserTranslator: boolean;
  wait(ms: number): Promise<void>;
}

const ADAPTER_TIMEOUT_MS = 3000;
const MIN_MEMORY_GB = 16;
const MIN_CORES = 8;

export function decideTier(facts: DeviceFacts): TierDecision {
  const usableOnPhone = facts.adapter === 'ok' || facts.adapter === 'no-f16';
  if (facts.mobile && usableOnPhone) return { tier: 'b', reason: 'phone' };
  if (facts.mobile && facts.adapter === 'none-api') return { tier: 'a', reason: 'no-webgpu' };
  if (facts.mobile) return { tier: 'a', reason: 'adapter-refused' };
  if (!facts.chromium || !facts.jspi) return { tier: 'a', reason: 'browser-not-tested' };
  if (facts.memoryGB === null || facts.memoryGB < MIN_MEMORY_GB) return { tier: 'a', reason: 'too-little-memory' };
  if (facts.adapter === 'ok') return { tier: 'c', reason: 'laptop' };
  if (!facts.isolated) return { tier: 'a', reason: 'not-isolated' };
  if (facts.cores < MIN_CORES) return { tier: 'a', reason: 'too-few-cores' };
  return { tier: 'd', reason: 'laptop-cpu' };
}

/** Android tablets answer `mobile: false`, and an iPad says it is a Mac, so one signal is not enough. */
function isMobile(nav: DeviceNavigator): boolean {
  if (nav.userAgentData?.mobile === true) return true;
  if (nav.platform === 'Android') return true;
  if (/iPhone|iPad/u.test(nav.userAgent)) return true;
  return nav.platform === 'MacIntel' && nav.maxTouchPoints > 1;
}

function classifyAdapter(adapter: GpuAdapterPort | null): AdapterState {
  if (adapter === null) return 'refused';
  const software = adapter.isFallbackAdapter === true || adapter.info?.isFallbackAdapter === true;
  if (software || adapter.info?.architecture === 'swiftshader') return 'software';
  if (!adapter.features.has('shader-f16')) return 'no-f16';
  return 'ok';
}

async function readAdapter(env: DeviceEnv): Promise<AdapterState> {
  const { gpu } = env.navigator;
  if (gpu === undefined) return 'none-api';
  // A driver that hangs must not hold the page, and one that throws is a refusal.
  const asked = gpu.requestAdapter().then(classifyAdapter, (): AdapterState => 'refused');
  return Promise.race([asked, env.wait(ADAPTER_TIMEOUT_MS).then((): AdapterState => 'refused')]);
}

async function readStorage(nav: DeviceNavigator): Promise<{ freeBytes: number | null; persisted: boolean }> {
  if (nav.storage === undefined) return { freeBytes: null, persisted: false };
  const [estimate, persisted] = await Promise.all([
    nav.storage.estimate().catch(() => null),
    nav.storage.persisted().catch(() => false),
  ]);
  if (estimate?.quota === undefined || estimate.usage === undefined) return { freeBytes: null, persisted };
  return { freeBytes: Math.max(0, estimate.quota - estimate.usage), persisted };
}

export async function readDeviceFacts(env: DeviceEnv): Promise<DeviceFacts> {
  const nav = env.navigator;
  const [adapter, storage] = await Promise.all([readAdapter(env), readStorage(nav)]);
  return {
    mobile: isMobile(nav),
    chromium: nav.userAgentData?.brands.some(({ brand }) => brand === 'Chromium') ?? false,
    jspi: env.jspi,
    adapter,
    isolated: env.isolated,
    cores: nav.hardwareConcurrency,
    memoryGB: nav.deviceMemory ?? null,
    browserTranslator: env.browserTranslator,
    ...storage,
  };
}

export function createCapabilityDetector(env: () => DeviceEnv): DetectCapability {
  let remembered: Promise<Capability> | null = null;
  const read = async (): Promise<Capability> => {
    const facts = await readDeviceFacts(env());
    const { adapter, mobile, browserTranslator, isolated, cores, memoryGB, freeBytes, persisted } = facts;
    return {
      ...decideTier(facts),
      webgpu: adapter === 'ok',
      mobile,
      browserTranslator,
      isolated,
      cores,
      memoryGB,
      freeBytes,
      persisted,
    };
  };
  return () => {
    remembered ??= read();
    return remembered;
  };
}

function browserDeviceEnv(): DeviceEnv {
  return {
    navigator,
    jspi: 'Suspending' in WebAssembly,
    isolated: globalThis.crossOriginIsolated,
    browserTranslator: 'Translator' in globalThis,
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}

export const detectCapability: DetectCapability = createCapabilityDetector(browserDeviceEnv);
