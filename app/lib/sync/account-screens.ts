/** Which screens count as a visit when the reader opens them (app/lib/sync/scheduler.ts). */
import { matchesPattern, tabOf } from '#app/lib/shell/contract';

const NAME_THE_READER = ['/settings', '/account'];

/** They say who is signed in, or show the words of the account. So they must not go on with an old answer. */
export function showsAccount(pathname: string): boolean {
  return tabOf(pathname) === 'notebook' || NAME_THE_READER.some((pattern) => matchesPattern({ pattern, pathname }));
}
