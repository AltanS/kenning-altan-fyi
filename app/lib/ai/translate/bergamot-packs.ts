/** Which packs a direction needs, and what the device says about them. */
import type { EngineReason, EngineStatus } from '#app/lib/ai/contracts';
import type { DevicePacks } from '#app/lib/packs/client';
import type { PackFailure, PackManifest, PackState, Packs } from '#app/lib/packs/manifest';
import { pairKey, type Lang, type PairKey } from '#app/lib/lang';

export const ENGINE_PACK = 'engine-bergamot';

export interface Step {
  direction: PairKey;
  from: Lang;
  to: Lang;
}

function step(from: Lang, to: Lang): Step {
  return { direction: pairKey(from, to), from, to };
}

/** Bergamot has models to and from English only. */
export function routeOf(from: Lang, to: Lang): Step[] {
  if (from === 'en' || to === 'en') return [step(from, to)];
  return [step(from, 'en'), step('en', to)];
}

export function mtPackId({ direction }: Step): string {
  return `mt-${direction}`;
}

export function packIds(from: Lang, to: Lang): string[] {
  return [ENGINE_PACK, ...routeOf(from, to).map(mtPackId)];
}

const FAILURE_REASONS = {
  network: 'network',
  hash: 'hash',
  'no-room': 'no-room',
  evicted: 'evicted',
  cancelled: null,
} satisfies Record<PackFailure, EngineReason | null>;

export function reasonOf(state: PackState): EngineReason | null {
  if (state.state === 'other-tab') return 'other-tab';
  return state.state === 'failed' ? FAILURE_REASONS[state.failure] : null;
}

export interface PackProgress {
  id: string;
  state: PackState;
}

export async function packStates(packs: Packs, ids: string[]): Promise<PackProgress[]> {
  return Promise.all(ids.map(async (id) => ({ id, state: await packs.state(id) })));
}

export function packBytes(manifest: PackManifest, id: string): number | null {
  const entry = manifest.packs.find((pack) => pack.id === id);
  return entry === undefined ? null : entry.files.reduce((sum, file) => sum + file.bytes, 0);
}

/** What still has to come over the network. null when the manifest does not list a pack that is missing. */
function missingBytes(manifest: PackManifest, found: PackProgress[]): number | null {
  let sum = 0;
  for (const { id, state } of found) {
    if (state.state === 'ready') continue;
    const bytes = packBytes(manifest, id);
    if (bytes === null) return null;
    sum += bytes - ('received' in state ? state.received : 0);
  }
  return sum;
}

function stateOf(found: PackProgress[]): EngineStatus {
  const states = found.map((pack) => pack.state).filter((state) => state.state !== 'ready');
  if (states.length === 0) return { state: 'ready' };
  if (states.some((state) => state.state === 'other-tab')) return { state: 'downloading', reason: 'other-tab' };
  const running = states.find((state) => state.state === 'downloading');
  if (running !== undefined) return { state: 'downloading', progress: running.received / running.total };
  const reason = states.map(reasonOf).find((value) => value !== null);
  return reason === undefined ? { state: 'needs-download' } : { state: 'failed', reason };
}

/** Sizes come from `listed`, which answers at once: a translation never waits for the server. */
export async function bergamotStatus(packs: DevicePacks, from: Lang, to: Lang): Promise<EngineStatus> {
  const [forward, back, manifest] = await Promise.all([
    packStates(packs, packIds(from, to)),
    packStates(packs, packIds(to, from)),
    packs.listed(),
  ]);
  const status = stateOf(forward);
  if (manifest === null) return status.state === 'ready' ? status : { state: 'unavailable' };
  const bytes = missingBytes(manifest, forward);
  if (bytes === null) return { state: 'unavailable' };
  const bytesReverse = missingBytes(manifest, back);
  const sized: EngineStatus = status.state === 'ready' ? status : { ...status, bytes };
  return bytesReverse === null ? sized : { ...sized, bytesReverse };
}
