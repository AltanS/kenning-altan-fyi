/**
 * The entries of a list, each with its place, for the key on the page.
 *
 * A course from outside may hold the same line twice. With the text as the key, React may leave out the second one,
 * and the owner would decide about a line that was never shown. The lists never change their order.
 */
export function inPlace<Entry>(entries: readonly Entry[]): { at: number; entry: Entry }[] {
  return entries.map((entry, at) => ({ at, entry }));
}
