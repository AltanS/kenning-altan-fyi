/**
 * Why a request got no answer at all. A browser says "Failed to fetch" for a dozen reasons, and only what stands
 * around the request tells them apart.
 */
import type { GateTarget } from './gate-rpc';
import { placeOf } from './place';
import { isLocal, type AiProblem } from './port';
import { BROWSER_SURROUNDINGS, type Surroundings } from './surroundings';

declare global {
  interface RequestInit {
    /** Chrome 142 and later. It says that a name stands for an address in this network, so plain http is allowed to it. */
    targetAddressSpace?: 'local';
  }
}

export interface NoAnswerFacts extends Pick<Surroundings, 'isOnline' | 'permission'> {
  /** Whether this browser lets a page reach plain http in the home network. */
  canReachPlainHttp: () => boolean;
}

/**
 * NOT 'permission-needed', although the permission often says `prompt` here. Chrome asks its question only when the
 * server has answered the connection. So `prompt` after a failure means that the server is off, or that somebody
 * closed the question, and the same tap on "Check" is right for both.
 */
export async function whyNoAnswer(target: GateTarget, facts: NoAnswerFacts): Promise<AiProblem> {
  const place = placeOf(target);
  if (place === 'home-network' && !facts.canReachPlainHttp()) return 'not-supported';
  if (!isLocal(place) && !facts.isOnline()) return 'offline';
  // A typed https address can stand at home too, and then it needs the same permission.
  const permission = await facts.permission(place === 'address' ? 'home-network' : place);
  return permission === 'denied' ? 'permission-denied' : 'unreachable';
}

/** What this browser says. */
export const browserFacts: NoAnswerFacts = {
  ...BROWSER_SURROUNDINGS,
  canReachPlainHttp: () => {
    let isRead = false;
    const init = {
      get targetAddressSpace() {
        isRead = true;
        return undefined;
      },
    };
    // A browser reads only the options that it knows.
    void new Request('https://kenning.invalid', init);
    return isRead;
  },
};
