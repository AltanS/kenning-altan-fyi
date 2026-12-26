/**
 * A short name for a text: 64 bits, the same on every device. It proves nothing and hides nothing.
 *
 * FNV-1a, twice. crypto.subtle would answer with a promise, and a Dexie transaction does not wait for one.
 */
export function shortHash(text: string): string {
  return [
    { start: 0x811c9dc5, prime: 0x01000193 },
    { start: 0x9e3779b9, prime: 0x85ebca6b },
  ]
    .map(({ start, prime }) => {
      let hash = start;
      for (let index = 0; index < text.length; index += 1) hash = Math.imul(hash ^ text.charCodeAt(index), prime) >>> 0;
      return hash.toString(16).padStart(8, '0');
    })
    .join('');
}
