/**
 * One sync cycle: what the server has comes in, then what this device has goes out.
 *
 * It can stop at any point and start again. A page and its cursor are saved together, a row stays unsent
 * until the server has said that it has it, and a row that arrives twice changes nothing.
 */
import type { Lang } from '#app/lib/lang';
import type { Kv } from '#app/lib/store/ports';
import type { Replica } from '#app/lib/store/replica';
import { ROW_BYTES, SYNC_LIMITS, type PushAnswer, type WireRow } from '#app/lib/sync/wire';
import type { SyncHttp } from './http';
import { isSyncFailed } from './sync-failed';

/**
 * What may go out. 'deletes' after the server said that the account is full: they are how the reader gets
 * below the limit again. 'none' when it did not take those either.
 */
export type PushScope = 'all' | 'deletes' | 'none';

export interface CycleDeps {
  userId: number;
  replica: Replica;
  kv: Kv;
  http: SyncHttp;
  scope: PushScope;
}

/** Bounds for loops that end by themselves. Past them something is wrong, and an endless loop would hide it. */
const MAX_PAGES = 10_000;
const MAX_PUSHES = 10_000;
const LANGUAGE_IDS = 1000;

export async function runCycle(deps: CycleDeps): Promise<void> {
  const { userId, kv, http, scope } = deps;
  if ((await kv.get('carriedOverFor')) !== userId) {
    await http.carryOver();
    await kv.set('carriedOverFor', userId);
  }
  const cycle = createCycle(deps);
  const oldVersion = await cycle.pull();
  await cycle.push(scope);
  // After the push: an old document that cannot be read must not hold back what the reader wrote.
  const hasOldRows = await mergeOldDocument(deps, oldVersion);
  if (hasOldRows) await cycle.push(scope);
  await askLanguages(deps);
}

function createCycle({ replica, kv, http }: CycleDeps) {
  let hasRestarted = false;
  let hasDated = false;

  /** True when `cause` was a new server store and everything starts over. Once per cycle, or two servers with two answers would keep it going. */
  async function restartsAfter(cause: unknown): Promise<boolean> {
    if (!isSyncFailed(cause) || cause.failure !== 'epoch-changed' || hasRestarted) return false;
    hasRestarted = true;
    await replica.restart();
    return true;
  }

  /** Answers the version of the old document. */
  async function pull(): Promise<number> {
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const { epoch, seq } = await replica.cursor();
      let answer;
      try {
        answer = await http.pull({ since: seq, epoch });
      } catch (cause) {
        if (await restartsAfter(cause)) continue;
        throw cause;
      }
      // The answer said what time it is. Before its rows meet the ones here, both must have a time.
      if (!hasDated) await replica.dateEdits();
      hasDated = true;
      await replica.applyPage(answer);
      if (!answer.more) return answer.blobVersion;
    }
    throw new Error('The server always has one more page.');
  }

  /** A full account still takes deletes. They go out before the refusal is passed on. */
  async function push(scope: PushScope): Promise<void> {
    if (scope === 'none') return;
    try {
      await send({ onlyDeletes: scope === 'deletes' });
    } catch (cause) {
      if (scope === 'all' && isSyncFailed(cause) && cause.failure === 'account-full') await send({ onlyDeletes: true });
      throw cause;
    }
  }

  async function send({ onlyDeletes }: { onlyDeletes: boolean }): Promise<void> {
    let limit: number = SYNC_LIMITS.pushRows;
    const deviceId = (await kv.get('deviceId')) ?? '';
    for (let batch = 0; batch < MAX_PUSHES; batch += 1) {
      const rows = await replica.unsent({ rows: limit, bytes: SYNC_LIMITS.pushBytesClient, onlyDeletes });
      if (rows.length === 0) return;

      const tooLarge = rows.filter((row) => isTooLarge(row));
      if (tooLarge.length > 0) {
        await refuse(tooLarge);
        continue;
      }

      const { epoch, seq } = await replica.cursor();
      let answer: PushAnswer;
      try {
        answer = await http.push({ deviceId, epoch, rows });
      } catch (cause) {
        if (await restartsAfter(cause)) {
          await pull();
          continue;
        }
        if (!isSyncFailed(cause) || cause.failure !== 'body-too-large') throw cause;
        if (rows.length === 1) await refuse(rows);
        limit = Math.max(1, Math.floor(rows.length / 2));
        continue;
      }
      await replica.settle({ sent: rows, rejected: answer.rejected });
      // Another device wrote between our pull and this push.
      if (answer.before !== seq || !(await replica.advance(answer))) await pull();
    }
    throw new Error('There is always one more row to send.');
  }

  /** The server would send the whole batch back, or this one row for ever. */
  async function refuse(rows: readonly WireRow[]): Promise<void> {
    await replica.settle({ sent: rows, rejected: rows.map(({ c, id }) => ({ c, id, reason: 'too-large' as const })) });
  }

  return { pull, push };
}

function isTooLarge(row: WireRow): boolean {
  return new TextEncoder().encode(JSON.stringify(row.p)).length > ROW_BYTES[row.c];
}

/**
 * Tabs and installed apps of the old build write one document, and nothing else tells us of their edits.
 * Each new version is merged once, row by row. Answers whether there was one.
 */
async function mergeOldDocument({ userId, replica, kv, http }: CycleDeps, version: number): Promise<boolean> {
  const merged = await kv.get('blobMergedFor');
  if (version === 0 || (merged?.userId === userId && merged.version >= version)) return false;
  const old = await http.oldDocument();
  if (old === null) return false;
  await replica.mergeOldDocument(old);
  return true;
}

/**
 * What the server said about the language of a word, null when it does not know it either. Asked once per
 * page load. An older build sends its rows without languages again and again, and each time they are filled
 * in from here.
 */
const answered = new Map<string, Lang | null>();

/** Last, because no edit of the reader waits for it. What it fills in stays on this device: every device asks for itself. */
async function askLanguages({ replica, http }: CycleDeps): Promise<void> {
  const missing = await replica.headwordsWithoutLanguage();
  const ids = missing.filter((id) => !answered.has(id)).slice(0, LANGUAGE_IDS);
  if (ids.length > 0) {
    const { languages } = await http.headwordLanguages(ids);
    for (const id of ids) answered.set(id, languages[id] ?? null);
  }
  const known = missing.flatMap((id) => {
    const lang = answered.get(id) ?? null;
    return lang === null ? [] : [[id, lang] as const];
  });
  if (known.length > 0) await replica.fillLanguages(Object.fromEntries(known));
}
