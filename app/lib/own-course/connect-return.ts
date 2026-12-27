/**
 * The return from OpenRouter. The code stands in the address of `/settings/connect`, so it is taken out of it
 * at the start of the page, before the router or anything else reads the address. Once per page: StrictMode
 * runs effects twice, and a code works one time only.
 */
import { CONNECT_PATH, finishConnect, type Connected } from './connect';
import type { OldAccountCommand } from './old-account';

/** Where to go after the return: where the reader left from, else their model in Settings. */
export function returnPath(returned: Connected | null): string {
  return returned === null || returned.back === '/' || returned.back === '/settings' ? '/settings#model' : returned.back;
}

export function createConnectReturn() {
  let returned: Connected | null = null;
  let isSent = false;

  return {
    take({ address, replace, storage }: { address: string; replace: (path: string) => void; storage?: Storage }): void {
      if (returned !== null || new URL(address).pathname !== CONNECT_PATH) return;
      returned = finishConnect({ address, replace, storage });
    },
    /** null when this page did not start on the address of the return. */
    read: (): Connected | null => returned,
    /** Hands the code to the maker, the first time only. */
    send(send: (command: Extract<OldAccountCommand, { type: 'connect' }>) => void): void {
      if (isSent || returned === null || returned.answer === null) return;
      isSent = true;
      send({ type: 'connect', ...returned.answer, stay: returned.stay });
    },
  };
}

export const connectReturn = createConnectReturn();
