/**
 * The kept keys of the reader's model connections. A gate calls this from its worker, and nothing else reads a key.
 * hidden-kv.ts says who can never see them.
 */
import { z } from 'zod';

import { KEY_PREFIX, keyName, type GateTarget, type KeptKey } from '#app/lib/ai/model/gate-rpc';
import { hiddenKv } from './hidden-kv';

export interface KeyStore {
  /** null also when the key was kept for another address: a gate must not send it to its own. */
  read: (connectionId: string) => Promise<string | null>;
  write: (connectionId: string, key: string) => Promise<void>;
  forget: (connectionId: string) => Promise<void>;
}

const keptKeySchema = z.object({ target: z.string(), key: z.string().min(1) });

/** The cause is not passed on: the message of `JSON.parse` quotes the text, and the key is in it. */
function readKept(text: string): z.infer<typeof keptKeySchema> | null {
  try {
    return keptKeySchema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
}

export function keyStore({ database, target }: { database: string; target: GateTarget }): KeyStore {
  const kv = hiddenKv(database);
  return {
    read: async (connectionId) => {
      const text = await kv.read(keyName(connectionId));
      const kept = text === null ? null : readKept(text);
      return kept?.target === target ? kept.key : null;
    },
    write: (connectionId, key) => kv.write(keyName(connectionId), JSON.stringify({ target, key } satisfies KeptKey)),
    forget: (connectionId) => kv.write(keyName(connectionId), null),
  };
}

/** For sign-out: every key of the device goes, also one whose connection is gone. */
export function forgetAllKeys(database: string): Promise<void> {
  return hiddenKv(database).forgetAll(KEY_PREFIX);
}
