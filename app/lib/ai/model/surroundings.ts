/**
 * What an adapter reads from the browser around it, apart from fetch. A gate and a door pass BROWSER_SURROUNDINGS,
 * a test passes its own.
 */
import { sleep } from './backoff';
import type { Place } from './port';

/** 'unknown': this browser has no such permission, so it says nothing about a failed request. */
export type NetworkPermission = 'granted' | 'prompt' | 'denied' | 'unknown';

export interface Surroundings {
  isOnline: () => boolean;
  permission: (place: Place) => Promise<NetworkPermission>;
  now: () => number;
  sleep: typeof sleep;
  random: () => number;
}

type NetworkPermissionName = 'loopback-network' | 'local-network';

declare global {
  interface Permissions {
    /** Chrome 145 and Firefox 153. The types of TypeScript do not have these names yet. */
    query(descriptor: { name: NetworkPermissionName }): Promise<PermissionStatus>;
  }
}

function permissionNameOf(place: Place): NetworkPermissionName | null {
  if (place === 'this-computer') return 'loopback-network';
  // An https name that somebody typed can lead to a computer at home, and nobody sees that before it answers.
  return place === 'home-network' || place === 'address' ? 'local-network' : null;
}

export const BROWSER_SURROUNDINGS: Surroundings = {
  isOnline: () => navigator.onLine,
  async permission(place) {
    const name = permissionNameOf(place);
    if (name === null) return 'unknown';
    try {
      return (await navigator.permissions.query({ name })).state;
    } catch {
      // Safari and older browsers throw on a name they do not know.
      return 'unknown';
    }
  },
  now: () => performance.now(),
  sleep,
  random: () => Math.random(),
};
