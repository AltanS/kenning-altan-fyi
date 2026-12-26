/** The page's view of the packs: what is there, and the calls that download and remove. */
import { createDeviceFiles } from '#app/lib/packs/device-files';
import { createLedger, type LedgerRow } from '#app/lib/packs/ledger';
import {
  PACKS_PATH,
  type PackEntry,
  type PackFailure,
  type PackManifest,
  type Packs,
  type PackState,
} from '#app/lib/packs/manifest';
import { parseManifest } from '#app/lib/packs/manifest-schema';
import { lockNameOf, totalBytes, type PacksEnv } from '#app/lib/packs/ports';

export { browserPacksEnv } from '#app/lib/packs/browser';
export type { PacksEnv } from '#app/lib/packs/ports';

export interface DevicePacks extends Packs {
  /** The entry as it was installed, also with no network. null when a file of the pack, or of one it requires, is missing. */
  installed(id: string): Promise<PackEntry | null>;
  /**
   * The list for sizes on a screen. It answers at once with what is known and asks the server at most every ten
   * minutes. So a translation never waits for a bad connection, and the server does not see when one is made.
   */
  listed(): Promise<PackManifest | null>;
}

/** The state in which a download ended when it did not end with 'ready'. */
export class PackError extends Error {
  readonly state: PackState;

  constructor(state: PackState) {
    super(`pack download ended as ${state.state}`);
    this.name = 'PackError';
    this.state = state;
  }
}

type Progress = (received: number, total: number) => void;

/** One download of one pack in this tab, shared by every caller that asks for it. */
interface Run {
  controller: AbortController;
  callers: number;
  received: number;
  total: number;
  listeners: Set<Progress>;
  done: Promise<void>;
}

/** Why the download of one pack did not work. */
type End = PackFailure | 'other-tab';

const MANIFEST_TIMEOUT_MS = 5000;
const LIST_AGE_MS = 10 * 60_000;

/** The entry and everything it requires, the required ones first. null when the list has a hole or a circle. */
function closure(list: PackManifest, id: string, path: ReadonlySet<string> = new Set()): PackEntry[] | null {
  const entry = list.packs.find((pack) => pack.id === id);
  if (!entry || path.has(id)) return null;
  const next = new Set([...path, id]);
  const required = entry.requires.map((other) => closure(list, other, next));
  if (required.includes(null)) return null;
  return [...new Set([...required.flatMap((packs) => packs ?? []), entry])];
}

function report(run: Run, received: number): void {
  run.received = received;
  for (const listener of run.listeners) listener(received, run.total);
}

export function createPacks(env: PacksEnv): DevicePacks {
  const ledger = createLedger(env.ledger);
  const files = createDeviceFiles(env.storage);
  const runs = new Map<string, Run>();
  /** The last end of a download of this page that was not 'ready'. */
  const ends = new Map<string, PackState>();

  async function fetchManifest(): Promise<PackManifest | null> {
    try {
      const signal = AbortSignal.timeout(env.manifestTimeoutMs ?? MANIFEST_TIMEOUT_MS);
      const response = await env.fetch(`${PACKS_PATH}manifest.json`, { cache: 'no-cache', signal });
      if (!response.ok) return null;
      const text = await response.text();
      const parsed = parseManifest(text);
      // The copy is a help for later, so a full disk must not lose the answer we have.
      if (parsed) await env.manifestCopy.write(text).catch(() => undefined);
      return parsed;
    } catch {
      return null;
    }
  }

  async function keptManifest(): Promise<PackManifest | null> {
    const text = await env.manifestCopy.read();
    return text === null ? null : parseManifest(text);
  }

  const now = env.now ?? Date.now;
  let shown: Promise<PackManifest | null> | null = null;
  let shownAt = 0;

  async function manifest(): Promise<PackManifest> {
    const fresh = await fetchManifest();
    if (fresh) {
      shown = Promise.resolve(fresh);
      shownAt = now();
      return fresh;
    }
    const kept = await keptManifest();
    if (!kept) throw new Error('No list of packs: the server did not answer and there is no kept copy.');
    return kept;
  }

  async function listed(): Promise<PackManifest | null> {
    if (shown !== null && now() - shownAt < LIST_AGE_MS) return shown;
    shownAt = now();
    const before = shown ?? keptManifest();
    const fresh = manifest().catch(() => null);
    shown = before.then((known) => known ?? fresh);
    const answer = await shown;
    // With nothing known the next call asks again: the reader may just have come online.
    if (answer === null) shown = null;
    return answer;
  }

  const installedEntry = (id: string): PackEntry | null => ledger.get(id)?.installed ?? null;

  async function installed(id: string, seen: ReadonlySet<string> = new Set()): Promise<PackEntry | null> {
    const entry = installedEntry(id);
    if (!entry || seen.has(id) || !(await files.complete(entry))) return null;
    const next = new Set([...seen, id]);
    const required = await Promise.all(entry.requires.map((other) => installed(other, next)));
    return required.every(Boolean) ? entry : null;
  }

  /** A download can end after its last file and before the ledger was written. */
  async function adopt(row: LedgerRow | null): Promise<PackEntry | null> {
    const entry = row?.started;
    if (!entry || row.installed || !(await files.complete(entry))) return null;
    const required = await Promise.all(entry.requires.map((other) => installed(other)));
    if (!required.every(Boolean)) return null;
    ledger.set(entry.id, { installed: entry, started: null });
    return entry;
  }

  async function lockedElsewhere(id: string, row: LedgerRow | null): Promise<boolean> {
    const required = (row?.started ?? row?.installed)?.requires ?? [];
    const others = [id, ...required].filter((other) => !runs.has(other));
    const held = await Promise.all(others.map((other) => env.isLockHeld(lockNameOf(other))));
    return held.some(Boolean);
  }

  /** Counts what the entry requires too, so the numbers after a reload are those of the running download. */
  async function progressOf(entry: PackEntry): Promise<{ received: number; total: number }> {
    const all = [...entry.requires.flatMap((other) => installedEntry(other) ?? []), entry];
    return { received: await files.bytes(all), total: totalBytes(all.flatMap((pack) => pack.files)) };
  }

  async function state(id: string): Promise<PackState> {
    const run = runs.get(id);
    if (run) return { state: 'downloading', received: run.received, total: run.total };
    const row = ledger.get(id);
    if (await lockedElsewhere(id, row)) return { state: 'other-tab' };
    const ready = (await installed(id)) ?? (await adopt(row));
    if (ready) return { state: 'ready', version: ready.version };
    const end = ends.get(id);
    if (end) return end;
    if (row?.installed) return { state: 'failed', failure: 'evicted', received: 0 };
    const started = row?.started;
    if (!started || !(await files.hasPart(started))) return { state: 'absent' };
    return { state: 'paused', ...(await progressOf(started)) };
  }

  async function fetchOwnFiles(entry: PackEntry, run: Run, base: number): Promise<End | null> {
    if (await files.complete(entry)) {
      report(run, base + totalBytes(entry.files));
      return null;
    }
    const job = env.startJob(entry, (received) => report(run, base + received));
    const stop = (): void => job.abort();
    run.controller.signal.addEventListener('abort', stop, { once: true });
    if (run.controller.signal.aborted) stop();
    const result = await job.done;
    run.controller.signal.removeEventListener('abort', stop);
    return result.ok ? null : result.reason;
  }

  /** The row says "started" before any byte, so what arrives can always be found again. */
  async function markStarted(entry: PackEntry): Promise<void> {
    const row = ledger.get(entry.id);
    const old = row?.started;
    ledger.set(entry.id, { installed: row?.installed ?? null, started: entry });
    // An older version that never finished would stay on the disk for ever, and it can be gigabytes.
    if (old && old.version !== entry.version) await files.drop([old], knownEntries());
  }

  const knownEntries = (): PackEntry[] =>
    ledger.rows().flatMap((row) => [row.installed, row.started].filter((entry) => entry !== null));

  async function markInstalled(entry: PackEntry): Promise<void> {
    const row = ledger.get(entry.id);
    const old = [row?.installed, row?.started].filter((other) => other !== null && other !== undefined);
    ledger.set(entry.id, { installed: entry, started: null });
    await files.drop(old, knownEntries());
  }

  async function perform(id: string, run: Run): Promise<End | null> {
    const list = await manifest().catch(() => null);
    const all = list && closure(list, id);
    const entry = all?.at(-1);
    if (!list || !all || !entry) return 'network';
    run.total = totalBytes(all.flatMap((pack) => pack.files));
    await markStarted(entry);

    let base = 0;
    for (const required of entry.requires) {
      if (run.controller.signal.aborted) return 'cancelled';
      const onProgress: Progress = (received) => report(run, base + received);
      try {
        await download(required, { signal: run.controller.signal, onProgress });
      } catch (error) {
        if (!(error instanceof PackError)) throw error;
        if (error.state.state === 'other-tab') return 'other-tab';
        if (run.controller.signal.aborted) return 'cancelled';
        // 'ready' here is an older version of the required pack, so the new one did not arrive.
        return error.state.state === 'failed' ? error.state.failure : 'network';
      }
      base += totalBytes((closure(list, required) ?? []).flatMap((pack) => pack.files));
      report(run, base);
    }
    if (run.controller.signal.aborted) return 'cancelled';
    const end = await fetchOwnFiles(entry, run, base);
    if (end) return end;
    await markInstalled(entry);
    return null;
  }

  async function endState(id: string, run: Run, end: End): Promise<PackState> {
    // Another tab goes on, so nothing of this page's memory may hide its result later.
    if (end === 'other-tab') return { state: 'other-tab' };
    const row = ledger.get(id);
    const entry = row?.started ?? row?.installed;
    const received = entry ? (await progressOf(entry)).received : 0;
    const aborted = end === 'cancelled' || run.controller.signal.aborted;
    const last: PackState =
      aborted && entry?.resumable ?
        { state: 'paused', received, total: run.total }
      : { state: 'failed', failure: aborted ? 'cancelled' : end, received };
    ends.set(id, last);
    return state(id);
  }

  async function execute(id: string, run: Run): Promise<void> {
    let end: End | null;
    try {
      end = await perform(id, run);
    } catch {
      end = 'no-room';
    } finally {
      runs.delete(id);
    }
    if (end) throw new PackError(await endState(id, run, end));
  }

  function start(id: string): Run {
    const run: Run = {
      controller: new AbortController(),
      callers: 0,
      received: 0,
      total: 0,
      listeners: new Set(),
      done: Promise.resolve(),
    };
    runs.set(id, run);
    ends.delete(id);
    run.done = execute(id, run);
    return run;
  }

  async function download(id: string, opts: { signal?: AbortSignal; onProgress?: Progress } = {}): Promise<void> {
    const { signal, onProgress } = opts;
    // Its answer changes nothing, and a browser that asks the reader must not hold the download.
    void env.persist().catch(() => false);
    // A pack that was just stopped is still closing its file, and this call wants a new start.
    const stopping = runs.get(id);
    if (stopping?.controller.signal.aborted) await stopping.done.catch(() => undefined);
    const run = runs.get(id) ?? start(id);
    run.callers += 1;
    if (onProgress) run.listeners.add(onProgress);
    let giveUp: ((error: PackError) => void) | undefined;
    const left = new Promise<never>((_resolve, reject) => {
      giveUp = reject;
    });
    // Nobody waits for it when the job ends first.
    left.catch(() => undefined);
    // The job stops only when the last caller gave up. An earlier one just stops waiting.
    const leave = (): void => {
      run.callers -= 1;
      if (onProgress) run.listeners.delete(onProgress);
      if (run.callers === 0) return run.controller.abort();
      giveUp?.(new PackError({ state: 'downloading', received: run.received, total: run.total }));
    };
    signal?.addEventListener('abort', leave, { once: true });
    if (signal?.aborted) leave();
    try {
      await Promise.race([run.done, left]);
    } finally {
      signal?.removeEventListener('abort', leave);
    }
  }

  async function isNeeded(id: string): Promise<boolean> {
    const dependants = ledger.rows().flatMap((row) => {
      const active = row.started && runs.has(row.started.id) ? row.started : null;
      return [row.installed, active].filter((entry) => entry !== null);
    });
    return dependants.some((entry) => entry.id !== id && entry.requires.includes(id));
  }

  async function remove(id: string): Promise<void> {
    if (await isNeeded(id)) return;
    const run = runs.get(id);
    if (run) {
      run.controller.abort();
      await run.done.catch(() => undefined);
    }
    // Its files are open over there, and deleting under its hands would leave a broken pack.
    if (await env.isLockHeld(lockNameOf(id))) throw new PackError({ state: 'other-tab' });
    const row = ledger.get(id);
    const own = [row?.installed, row?.started].filter((entry) => entry !== null && entry !== undefined);
    ledger.set(id, null);
    ends.delete(id);
    await files.drop(own, knownEntries());
  }

  return {
    manifest,
    listed,
    installed: (id) => installed(id),
    state,
    download,
    remove,
    usedBytes: () => files.bytes(knownEntries()),
  };
}
