/**
 * CONTRACT 3b. Target path in the app: app/lib/store/entry-id.ts
 * Owner after the fan-out: lead. Imported by the store, the sync server (carry-over, forgetting an old search) and their tests.
 * Base: design/O4/spike/store/history-id.ts, which the carry-over test ran. One change: the day is part
 * of the id, because a page entry is one lookup on one day (owner decision A, O1 section 11).
 */

/** 'YYYY-MM-DD' of an instant in UTC. Used for every row that is copied from an old store or an old table. */
export function utcDay(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

/** 'YYYY-MM-DD' of an instant on this device. Used for every new entry. */
export function localDay(at: number, offsetMinutes = -new Date(at).getTimezoneOffset()): string {
  return utcDay(at + offsetMinutes * 60_000);
}

/** One row per day, direction and text, the same id on every device and on the server. */
export async function entryId(input: { day: string; from: string; to: string; query: string }): Promise<string> {
  const text = [input.day, input.from, input.to, input.query.normalize('NFC').trim().replace(/\s+/g, ' ')].join('\u0000');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return 'h:' + Array.from(digest.subarray(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
