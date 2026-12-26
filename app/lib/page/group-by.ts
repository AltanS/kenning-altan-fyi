/** `Map.groupBy`, which older phones do not have. The groups keep the order in which their keys first came. */
export function groupBy<T>(rows: readonly T[], keyOf: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [row]);
    if (group !== undefined) group.push(row);
  }
  return groups;
}
