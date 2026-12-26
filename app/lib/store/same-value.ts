/**
 * True when two answers of one live query read the same.
 *
 * It looks into arrays, plain objects, maps and sets. Any other type counts as changed, which costs one
 * render too many and never shows an old value.
 */
export function isSameValue<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  if (Object.getPrototypeOf(Object(a)) !== Object.getPrototypeOf(Object(b))) return false;
  const left = partsOf(a);
  const right = partsOf(b);
  if (left === null || right === null || left.length !== right.length) return false;
  return left.every((part, index) => isSameValue(part, right[index]));
}

/** null for a primitive and for a type that has no parts to compare. */
function partsOf<T>(value: T) {
  if (Array.isArray(value)) return value;
  if (value instanceof Map || value instanceof Set) return [...value];
  if (Object(value) !== value || Object.getPrototypeOf(value) !== Object.prototype) return null;
  return Object.entries(Object(value));
}
