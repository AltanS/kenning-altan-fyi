/** A browser in memory: disk, caches, locks, ledger. Its download job is the real job.ts over real fetch. */
import { createPacks } from '#app/lib/packs/client';
import { runJob } from '#app/lib/packs/job';
import type { PackEntry } from '#app/lib/packs/manifest';
import type { DiskFile, JobStorage, Net, PacksEnv, StartJob, WithLock } from '#app/lib/packs/ports';

import { sha, type FakeServer } from './fake-server';

export const CHUNK = 1000;

export function createDevice(server: FakeServer) {
  const cache = new Map<string, Response>();
  const big = new Map<string, Uint8Array>();
  const parts = new Map<string, Uint8Array>();
  const locks = new Set<string>();
  const sleeps: number[] = [];
  const settings = {
    capacity: Number.POSITIVE_INFINITY,
    offline: false,
    stallMs: 2000,
    tickMs: 300,
    silent: false,
    now: 0,
  };
  let ledger: string | null = null;
  let manifestCopy: string | null = null;
  let clock = 0;

  const openPart = (name: string): DiskFile => {
    const data = (): Uint8Array => parts.get(name) ?? new Uint8Array(0);
    parts.set(name, data());
    return {
      size: () => data().length,
      truncate: (size) => void parts.set(name, data().slice(0, size)),
      write(piece, at) {
        if (at + piece.length > settings.capacity) throw new DOMException('full', 'QuotaExceededError');
        const next = new Uint8Array(Math.max(data().length, at + piece.length));
        next.set(data());
        next.set(piece, at);
        parts.set(name, next);
        return piece.length;
      },
      flush: () => undefined,
      close: () => undefined,
    };
  };

  const storage: JobStorage & PacksEnv['storage'] = {
    hasSmall: async (url, bytes) => cache.get(url)?.headers.get('content-length') === String(bytes),
    bigSize: async (name) => big.get(name)?.length ?? null,
    partSize: async (name) => parts.get(name)?.length ?? null,
    deleteSmall: async (url) => void cache.delete(url),
    async deleteBig(name) {
      big.delete(name);
      parts.delete(name);
    },
    putSmall: async (url, response) => void cache.set(url, response),
    openPart: async (name) => openPart(name),
    async finishPart(name) {
      big.set(name, parts.get(name) ?? new Uint8Array(0));
      parts.delete(name);
    },
  };

  const net: Net = {
    fetch: (url, init) => fetch(server.base + url, init),
    sleep: async (ms) => void sleeps.push(ms),
    sha256: async (data) => sha(data),
    now: () => (clock += settings.tickMs),
    get stallMs() {
      return settings.stallMs;
    },
  };

  const withLock: WithLock = async (name, work) => {
    if (locks.has(name)) return null;
    locks.add(name);
    try {
      return await work();
    } finally {
      locks.delete(name);
    }
  };

  const jobs: string[] = [];
  const startJob: StartJob = (pack: PackEntry, onProgress) => {
    jobs.push(pack.id);
    const controller = new AbortController();
    const done = runJob(pack, { storage, withLock, net, signal: controller.signal, onProgress });
    return { done, abort: () => controller.abort() };
  };

  let persisted = 0;
  let listRequests = 0;
  const env: PacksEnv = {
    async fetch(url, init) {
      listRequests += 1;
      if (settings.offline) throw new TypeError('offline');
      // A connection that is there but gives no answer.
      if (settings.silent) return new Promise(() => {});
      return fetch(server.base + url, init);
    },
    manifestCopy: {
      read: async () => manifestCopy,
      write: async (text) => void (manifestCopy = text),
    },
    ledger: { read: () => ledger, write: (text) => void (ledger = text) },
    storage,
    isLockHeld: async (name) => locks.has(name),
    startJob,
    persist: async () => (persisted += 1) > 0,
    now: () => settings.now,
  };

  return {
    packs: createPacks(env),
    /** The same browser after a reload. */
    reload: () => createPacks(env),
    cache,
    big,
    parts,
    locks,
    jobs,
    sleeps,
    settings,
    persisted: () => persisted,
    listRequests: () => listRequests,
  };
}

export function entry(id: string, files: PackEntry['files'], extra: Partial<PackEntry> = {}): PackEntry {
  return {
    id,
    kind: 'mt',
    version: '1',
    files,
    requires: [],
    resumable: false,
    licence: 'test',
    attribution: 'test',
    ...extra,
  };
}
