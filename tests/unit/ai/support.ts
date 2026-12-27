/** Fakes for the parts the translation engines are built on. */
import type { BergamotWorker, Timers } from '#app/lib/ai/translate/bergamot-client';
import type { BergamotReply, BergamotRequest } from '#app/lib/ai/translate/bergamot-protocol';
import type { DevicePacks } from '#app/lib/packs/client';
import type { PackEntry, PackManifest, PackState } from '#app/lib/packs/manifest';
import { pairKey, type Lang } from '#app/lib/lang';

function entry(id: string, urls: string[], bytes: number): PackEntry {
  return {
    id,
    kind: id.startsWith('mt-') ? 'mt' : 'engine',
    version: '1',
    files: urls.map((url) => ({ url, bytes, sha256: '' })),
    requires: [],
    resumable: false,
    licence: '',
    attribution: '',
  };
}

function mt(from: Lang, to: Lang): PackEntry {
  const direction = pairKey(from, to);
  const urls = ['model', 'lex', 'vocab'].map((part) => `/packs/${direction}.${part}.gz`);
  return { ...entry(`mt-${direction}`, urls, 10), requires: ['engine-bergamot'] };
}

export const MANIFEST: PackManifest = {
  manifestVersion: 1,
  generatedAt: '',
  packs: [
    entry('engine-bergamot', ['/packs/bergamot.wasm'], 5),
    ...(['de', 'tr', 'es'] as const).flatMap((lang) => [mt(lang, 'en'), mt('en', lang)]),
  ],
};

function bytesOf(packs: PackEntry[]): number {
  return packs.flatMap((pack) => pack.files).reduce((sum, file) => sum + file.bytes, 0);
}

export function fakePacks(options: { ready?: string[]; states?: Map<string, PackState>; offline?: boolean } = {}) {
  const ready = new Set(options.ready);
  const downloads: string[] = [];
  const packs: DevicePacks = {
    async manifest() {
      if (options.offline === true) throw new Error('offline');
      return MANIFEST;
    },
    async listed() {
      return options.offline === true ? null : MANIFEST;
    },
    async state(id) {
      if (ready.has(id)) return { state: 'ready', version: '1' };
      return options.states?.get(id) ?? { state: 'absent' };
    },
    async installed(id) {
      return ready.has(id) ? (MANIFEST.packs.find((pack) => pack.id === id) ?? null) : null;
    },
    async download(id, opts) {
      downloads.push(id);
      // As the real client does: the bytes of the required packs count too, and they come first.
      const wanted = MANIFEST.packs.filter((pack) => pack.id === id);
      const required = new Set(wanted.flatMap((pack) => pack.requires));
      const before = bytesOf(MANIFEST.packs.filter((pack) => required.has(pack.id)));
      const total = before + bytesOf(wanted);
      opts?.onProgress?.(before, total);
      opts?.onProgress?.(before + 1, total);
      ready.add(id);
    },
    async remove() {},
    async usedBytes() {
      return 0;
    },
  };
  return { packs, downloads };
}

type Answer = (request: BergamotRequest) => BergamotReply | null;

/** What one engine takes for a direction, in millions of bytes, as measured with the real files. */
const HEAP_MB = new Map([['tr-en', 136], ['en-tr', 134], ['de-en', 206], ['es-en', 205], ['en-de', 205], ['en-es', 205]]);

/** The measured size for a direction next to English, and the largest measured one for two. */
export function heapOf(route: BergamotRequest['route']): number {
  const [first] = route;
  return (route.length > 1 ? 304 : (HEAP_MB.get(first?.direction ?? '') ?? 205)) * 1_000_000;
}

/** Answers with the target language around the text, and an English middle step for two directions. */
export const echo: Answer = ({ id, route, text }) => ({
  id,
  ok: true,
  heapBytes: heapOf(route),
  text: `${route.at(-1)?.to}(${text})`,
  via: route.length > 1 ? `en(${text})` : null,
});

export interface FakeWorker {
  requests: BergamotRequest[];
  terminated: boolean;
  crash(): void;
}

export function fakeWorkers(answer: Answer = echo) {
  const spawned: FakeWorker[] = [];
  const spawn = (): BergamotWorker => {
    const listeners = new Map<string, (event: { data: BergamotReply }) => void>();
    const emit = (type: string, data: BergamotReply): void => listeners.get(type)?.({ data });
    const record: FakeWorker = {
      requests: [],
      terminated: false,
      crash: () => emit('error', { id: 0, ok: false, message: '', reason: null }),
    };
    spawned.push(record);
    return {
      postMessage(request) {
        record.requests.push(request);
        const reply = answer(request);
        if (reply !== null) queueMicrotask(() => emit('message', reply));
      },
      addEventListener(type: string, listener: (event: { data: BergamotReply }) => void) {
        listeners.set(type, listener);
      },
      terminate() {
        record.terminated = true;
      },
    };
  };
  return { spawn, spawned };
}

export function fakeTimers() {
  const pending = new Set<{ ms: number; task: () => void }>();
  const timers: Timers = {
    after(ms, task) {
      const timer = { ms, task };
      pending.add(timer);
      return () => pending.delete(timer);
    },
  };
  return { timers, pending };
}

/** Lets all pending promise callbacks run. */
export function settle(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}
