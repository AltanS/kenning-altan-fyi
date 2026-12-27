/**
 * Why a request got no answer at all. A browser says "Failed to fetch" for a dozen reasons, and only what stands
 * around the request tells them apart.
 */
import type { GateTarget } from './gate-rpc';
import type { AiProblem } from './port';

/** The question of Chrome and Firefox: may this site reach programs on this computer, or devices in this network. */
export type NetworkPermission = 'loopback-network' | 'local-network';

declare global {
  interface Permissions {
    query(descriptor: { name: NetworkPermission }): Promise<PermissionStatus>;
  }
  interface RequestInit {
    /** Chrome 142 and later. It says that a name stands for an address in this network, so plain http is allowed to it. */
    targetAddressSpace?: 'local';
  }
}

export interface NoAnswerFacts {
  isOnline: () => boolean;
  /** null: this browser has no such permission. */
  permission: (name: NetworkPermission) => Promise<PermissionState | null>;
  /** Whether this browser lets a page reach plain http in the home network. */
  canReachPlainHttp: () => boolean;
}

/**
 * NOT 'permission-needed', although the permission often says `prompt` here. Chrome asks its question only when the
 * server has answered the connection. So `prompt` after a failure means that the server is off, or that somebody
 * closed the question, and the same tap on "Check" is right for both.
 */
export async function whyNoAnswer(target: GateTarget, facts: NoAnswerFacts): Promise<AiProblem> {
  if (target.startsWith('http://') && !facts.canReachPlainHttp()) return 'not-supported';
  const isLoopback = target.startsWith('loopback:');
  const isTyped = target.includes('://');
  if (!isLoopback && !target.startsWith('http://') && !facts.isOnline()) return 'offline';
  if (!isLoopback && !isTyped) return 'unreachable';
  const permission = await facts.permission(isLoopback ? 'loopback-network' : 'local-network');
  return permission === 'denied' ? 'permission-denied' : 'unreachable';
}

/** What this browser says. */
export const browserFacts: NoAnswerFacts = {
  isOnline: () => navigator.onLine,
  permission: async (name) => {
    try {
      return (await navigator.permissions.query({ name })).state;
    } catch {
      return null;
    }
  },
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
