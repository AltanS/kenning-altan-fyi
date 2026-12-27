/** Where a gate reaches, read from its target: it decides who pays, how long to wait, and which permission counts. */
import type { GateTarget } from './gate-rpc';
import type { Place } from './port';

export function placeOf(target: GateTarget): Place {
  if (target.startsWith('loopback:')) return 'this-computer';
  if (target.startsWith('http://')) return 'home-network';
  return target.startsWith('https://') ? 'address' : 'cloud';
}
