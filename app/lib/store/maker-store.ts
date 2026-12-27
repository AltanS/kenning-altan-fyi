/**
 * What only the course maker keeps, in the values of this device: the run that is under way, and the key of the
 * reader's model account when they chose "Stay connected". hidden-kv.ts says who can never see them. In a database
 * that is left over nothing is kept, so there a run lives only as long as its tab.
 */
import { makerStateSchema, type MakerState } from '#app/lib/own-course/run';
import type { MakerStore } from '#app/lib/own-course/worker/maker';
import { hiddenKv } from './hidden-kv';
import { MAKER_KEYS } from './maker-keys';

export function makerStore(database: string): MakerStore {
  const { read, write } = hiddenKv(database);
  return {
    readKey: () => read(MAKER_KEYS.key),
    writeKey: (key) => write(MAKER_KEYS.key, key),
    readRun: async () => {
      const text = await read(MAKER_KEYS.run);
      return text === null ? null : readRun(text);
    },
    writeRun: (state) => write(MAKER_KEYS.run, state === null ? null : JSON.stringify(state)),
  };
}

/**
 * A run of another build that cannot be read counts as none. The cause is not passed on: the message of
 * `JSON.parse` quotes the text, and the wish of the reader is in it.
 */
function readRun(text: string): MakerState | null {
  try {
    return makerStateSchema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
}
