/** The line under the account. The provider may leave out any number, and a sentence names only what it has. */
import type { Account } from './worker/protocol';

type Connected = Extract<Account, { connected: true }>;

export type AccountLine =
  | { key: 'modelConnected'; leftUsd: number; limitUsd: number; endsAt: string }
  | { key: 'modelConnectedNoEnd'; leftUsd: number; limitUsd: number }
  | { key: 'modelConnectedPlain' };

export function accountLine({ leftUsd, limitUsd, endsAt }: Pick<Connected, 'leftUsd' | 'limitUsd' | 'endsAt'>): AccountLine {
  if (leftUsd === null || limitUsd === null) return { key: 'modelConnectedPlain' };
  if (endsAt === null) return { key: 'modelConnectedNoEnd', leftUsd, limitUsd };
  return { key: 'modelConnected', leftUsd, limitUsd, endsAt };
}
