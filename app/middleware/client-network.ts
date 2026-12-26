/**
 * What counts as "one address" when tries are counted.
 *
 * AN IPv6 HOME IS A NETWORK, NOT AN ADDRESS. A provider hands a household at
 * least the last 64 bits, so a script that counts up through them would have a
 * fresh allowance for every try. The first 64 bits are what one connection has,
 * as one IPv4 address is.
 *
 * Pure. The caller gets the address from the header that `server.ts` writes.
 */
import { isIPv6 } from 'node:net';

const NETWORK_GROUPS = 4;
const ALL_GROUPS = 8;

/** How a dual-stack socket reports an IPv4 client. */
const MAPPED_IPV4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i;

/** An IPv4 address as it is, an IPv6 address cut to its first 64 bits, and anything else unchanged. */
export function networkOf(address: string): string {
  const mapped = MAPPED_IPV4.exec(address)?.[1];
  if (mapped !== undefined) return mapped;
  if (!isIPv6(address)) return address;

  const [bare = ''] = address.split('%');
  const [head = '', tail] = bare.split('::');
  const left = groupsOf(head);
  const right = tail === undefined ? [] : groupsOf(tail);
  const missing = Math.max(ALL_GROUPS - left.length - right.length, 0);
  const groups = [...left, ...Array.from({ length: missing }, () => '0'), ...right];
  return `${groups.slice(0, NETWORK_GROUPS).map(withoutZeros).join(':')}::/64`;
}

function groupsOf(part: string): string[] {
  return part === '' ? [] : part.split(':');
}

/** `0db8` and `DB8` are one group. */
function withoutZeros(group: string): string {
  return Number.parseInt(group, 16).toString(16);
}
