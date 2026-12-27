/** From what the learner chose or typed to a connection, as the device keeps it. Pure. */
import { gateTargetOf, isGateTarget, type GateTarget, type TypedTarget } from './gate-rpc';
import { placeOf } from './place';
import { dialectOf, type Connection, type ConnectionDraft, type Dialect, type Place, type ProviderId } from './port';
import { PROVIDER_NAMES } from './provider-names';

export type RefusedReason = Extract<TypedTarget, { refused: string }>['refused'] | 'not-an-address' | 'has-password';

/** No gate may reach this address. A screen that has asked gateTargetOf() first never meets it. */
export class RefusedAddress extends Error {
  override readonly name = 'RefusedAddress';
  readonly reason: RefusedReason;

  constructor(reason: RefusedReason) {
    super('No gate may reach this address: ' + reason);
    this.reason = reason;
  }
}

interface Destination {
  baseUrl: string | null;
  target: GateTarget | null;
  place: Place;
  label: string;
}

function labelOf({ provider, place, url }: { provider: ProviderId; place: Place; url: URL }): string {
  const name = PROVIDER_NAMES[provider];
  if (name === null) return url.host;
  return place === 'this-computer' ? name + ' on this computer' : name + ' at ' + url.host;
}

function typedDestination(provider: ProviderId, address: string): Destination {
  if (!URL.canParse(address)) throw new RefusedAddress('not-an-address');
  const url = new URL(address);
  // It would be kept and shown as part of the address, and a key has a field of its own.
  if (url.username !== '' || url.password !== '') throw new RefusedAddress('has-password');
  const typed = gateTargetOf(url);
  if ('refused' in typed) throw new RefusedAddress(typed.refused);
  const place = placeOf(typed.target);
  return { baseUrl: (url.origin + url.pathname).replace(/\/+$/u, ''), target: typed.target, place, label: labelOf({ provider, place, url }) };
}

function fixedDestination({ provider, baseUrl, place }: Dialect): Destination {
  const label = PROVIDER_NAMES[provider] ?? provider;
  if (baseUrl === null) return { baseUrl, target: null, place, label };
  if (!isGateTarget(provider)) throw new Error('No gate for ' + provider);
  return { baseUrl, target: provider, place, label };
}

function destinationOf(dialect: Dialect, typed: string | undefined): Destination {
  const isFixed = dialect.place !== 'this-computer' && dialect.place !== 'address';
  if (isFixed && typed !== undefined) throw new Error(dialect.provider + ' has an address of its own.');
  if (isFixed) return fixedDestination(dialect);
  const address = typed ?? dialect.baseUrl;
  if (address === null) throw new RefusedAddress('not-an-address');
  return typedDestination(dialect.provider, address);
}

export function connectionFrom({ provider, baseUrl }: ConnectionDraft, { id, addedAt }: Pick<Connection, 'id' | 'addedAt'>): Connection {
  const dialect = dialectOf(provider);
  return { id, provider, protocol: dialect.protocol, ...destinationOf(dialect, baseUrl), addedAt };
}
