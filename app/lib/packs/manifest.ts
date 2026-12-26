/**
 * CONTRACT 7 of 8. Target path in the app: app/lib/packs/manifest.ts
 * Owner after the fan-out: lead. Implemented by the engine owner, used by every screen that downloads.
 *
 * Base: F1 section 6.1 item 5, with the fields O6 asked for (pair, requires, manifestVersion).
 * Rules: packs are immutable files under PACKS_PATH with a content hash in the name. They are never in the
 * service worker precache. A download always sends a Range header, so no proxy compresses it.
 * The hash list comes from our own server: it proves a clean transfer, not an honest server.
 * Changes after the engine round (design/O5/DESIGN.md section 5): chunk hashes for a resumed file, the runtime of a
 * model pack, and the states 'paused' and 'other-tab'. Free space is not asked first, see `download`.
 */
import type { Lang } from '#app/lib/lang';

export type PackKind = 'engine' | 'mt' | 'lexicon' | 'course' | 'sentences' | 'lm';

export interface PackFile {
  url: string;
  bytes: number;
  sha256: string;
  /** Only on a file of a resumable pack: the chunk size in bytes, and one sha256 per chunk in order. */
  chunk?: number;
  chunkSha256?: string[];
}

export interface PackEntry {
  id: string;
  kind: PackKind;
  version: string;
  files: PackFile[];
  /** For 'mt': the direction this pack serves. */
  pair?: { from: Lang; to: Lang };
  /** For 'course' and 'sentences': the language. */
  lang?: Lang;
  /** Pack ids that must be present first, for example the engine of an 'mt' pack. */
  requires: string[];
  /** true: stored in OPFS by range requests and resumed after a cut. false: stored in the Cache API and started again. */
  resumable: boolean;
  /** For 'lm' and for the engine pack of a model: 'litert' serves tier 'c', 'wllama' serves tier 'd'. */
  runtime?: 'litert' | 'wllama';
  licence: string;
  attribution: string;
}

/** GET PACKS_PATH + 'manifest.json'. */
export interface PackManifest {
  manifestVersion: 1;
  generatedAt: string;
  packs: PackEntry[];
}

export type PackFailure = 'network' | 'hash' | 'no-room' | 'evicted' | 'cancelled';

export type PackState =
  | { state: 'absent' }
  | { state: 'downloading'; received: number; total: number }
  /** A part of the file is on the disk. It goes on after a tap, never by itself. */
  | { state: 'paused'; received: number; total: number }
  /** Another tab of this browser downloads it. */
  | { state: 'other-tab' }
  | { state: 'ready'; version: string }
  | { state: 'failed'; failure: PackFailure; received: number };

export interface Packs {
  manifest(): Promise<PackManifest>;
  state(id: string): Promise<PackState>;
  /**
   * Asks for persistent storage, then starts. Resolves when the pack is ready. An abort pauses a resumable pack.
   * The browser's number for free space is not the disk, so only a failed write gives 'no-room'. The partial file stays.
   */
  download(id: string, opts?: { signal?: AbortSignal; onProgress?: (received: number, total: number) => void }): Promise<void>;
  remove(id: string): Promise<void>;
  /** Bytes of all packs on this device. */
  usedBytes(): Promise<number>;
}

export const PACKS_PATH = '/packs/';
/** The Cache API bucket. The service worker and the stop switch never delete a cache with this prefix. */
export const PACKS_CACHE = 'packs-v1';
export const PACKS_CACHE_PREFIX = 'packs-';
