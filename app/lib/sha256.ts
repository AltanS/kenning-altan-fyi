/**
 * SHA-256 of a text, as base64url. The same as `createHash('sha256').update(text).digest('base64url')` of Node.
 *
 * For names that the device and the server must both find. Not for secrets. crypto.subtle would answer with a
 * promise, and neither a Dexie transaction nor a live query waits for one.
 */

/** The first 32 bits after the point of the cube roots of the first 64 primes. */
const ROUNDS = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be,
  0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa,
  0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85,
  0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
  0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f,
  0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

type State = [number, number, number, number, number, number, number, number];

/** The same of the square roots of the first 8 primes. */
const START: State = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];

const BLOCK = 64;

export function sha256(text: string): string {
  const message = padded(new TextEncoder().encode(text));
  let state = START;
  for (let at = 0; at < message.byteLength; at += BLOCK) state = afterBlock(state, new DataView(message.buffer, at, BLOCK));
  const digest = new DataView(new ArrayBuffer(32));
  for (const [index, word] of state.entries()) digest.setUint32(index * 4, word);
  const letters = Array.from(new Uint8Array(digest.buffer), (byte) => String.fromCharCode(byte)).join('');
  return btoa(letters).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** The text, one bit, zeros, and the length in bits, in whole blocks. */
function padded(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const message = new Uint8Array(Math.ceil((bytes.length + 9) / BLOCK) * BLOCK);
  message.set(bytes);
  message[bytes.length] = 0x80;
  // 32 bits of length are 512 MB, and no text here comes near that.
  new DataView(message.buffer).setUint32(message.length - 4, bytes.length * 8);
  return message;
}

function turned(word: number, by: number): number {
  return (word >>> by) | (word << (32 - by));
}

function afterBlock(state: State, block: DataView): State {
  const words = new DataView(new ArrayBuffer(ROUNDS.length * 4));
  const word = (index: number): number => words.getUint32(index * 4);
  let [a, b, c, d, e, f, g, h] = state;
  for (const [index, round] of ROUNDS.entries()) {
    words.setUint32(index * 4, index < 16 ? block.getUint32(index * 4) : nextWord(word, index));
    const one = h + (turned(e, 6) ^ turned(e, 11) ^ turned(e, 25)) + ((e & f) ^ (~e & g)) + round + word(index);
    const two = (turned(a, 2) ^ turned(a, 13) ^ turned(a, 22)) + ((a & b) ^ (a & c) ^ (b & c));
    [h, g, f, e, d, c, b, a] = [g, f, e, (d + one) >>> 0, c, b, a, (one + two) >>> 0];
  }
  const [a0, b0, c0, d0, e0, f0, g0, h0] = state;
  return [(a0 + a) >>> 0, (b0 + b) >>> 0, (c0 + c) >>> 0, (d0 + d) >>> 0, (e0 + e) >>> 0, (f0 + f) >>> 0, (g0 + g) >>> 0, (h0 + h) >>> 0];
}

function nextWord(word: (index: number) => number, index: number): number {
  const [far, near] = [word(index - 15), word(index - 2)];
  const first = turned(far, 7) ^ turned(far, 18) ^ (far >>> 3);
  const second = turned(near, 17) ^ turned(near, 19) ^ (near >>> 10);
  return (word(index - 16) + first + word(index - 7) + second) >>> 0;
}
