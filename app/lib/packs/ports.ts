/**
 * The browser parts that the download logic needs. They are arguments, so node:test can run the logic with a
 * memory disk and a fake server, and only browser-storage.ts and browser.ts touch the real APIs.
 */
import type { PackEntry, PackFile } from '#app/lib/packs/manifest';
import type { JobResult } from '#app/lib/packs/messages';

/** One open file on the disk. It mirrors FileSystemSyncAccessHandle, which is synchronous. */
export interface DiskFile {
  size(): number;
  truncate(size: number): void;
  /** Returns the number of bytes that were written. */
  write(data: Uint8Array<ArrayBuffer>, at: number): number;
  flush(): void;
  close(): void;
}

export interface Net {
  fetch(url: string, init: RequestInit): Promise<Response>;
  sleep(ms: number): Promise<void>;
  /** Lower case hex. */
  sha256(data: Uint8Array<ArrayBuffer>): Promise<string>;
  now(): number;
  /** How long a request may give no byte. Default 30 s. */
  stallMs?: number;
}

/** What is on the device, read side and delete side. */
export interface PackStorage {
  hasSmall(url: string, bytes: number): Promise<boolean>;
  /** Size of the finished big file, null when there is none. */
  bigSize(name: string): Promise<number | null>;
  partSize(name: string): Promise<number | null>;
  deleteSmall(url: string): Promise<void>;
  /** Removes the finished file and the .part file. */
  deleteBig(name: string): Promise<void>;
}

/** What a download job writes. */
export interface JobStorage extends Pick<PackStorage, 'hasSmall' | 'bigSize'> {
  putSmall(url: string, response: Response): Promise<void>;
  openPart(name: string): Promise<DiskFile>;
  /** Gives the .part file its final name. */
  finishPart(name: string): Promise<void>;
}

/** Runs the work while it holds the lock. null when another holder has it. */
export type WithLock = (name: string, work: () => Promise<JobResult>) => Promise<JobResult | null>;

export interface JobHandle {
  done: Promise<JobResult>;
  abort(): void;
}

export type StartJob = (entry: PackEntry, onProgress: (received: number) => void) => JobHandle;

export interface TextStore {
  read(): string | null;
  write(text: string): void;
}

export interface PacksEnv {
  fetch(url: string, init: RequestInit): Promise<Response>;
  /** The last good manifest, for a start with no network. */
  manifestCopy: { read(): Promise<string | null>; write(text: string): Promise<void> };
  ledger: TextStore;
  storage: PackStorage;
  isLockHeld(name: string): Promise<boolean>;
  startJob: StartJob;
  persist(): Promise<boolean>;
  manifestTimeoutMs?: number;
  now?: () => number;
}

export const lockNameOf = (id: string): string => `kenning-pack:${id}`;

export const totalBytes = (files: readonly PackFile[]): number => files.reduce((sum, file) => sum + file.bytes, 0);
