/**
 * Indexes each value under every key it names.
 *
 * @param values - The values to index, in the order each group should keep.
 * @param keysOf - Names the keys one value belongs under. A key yielded twice indexes the value twice.
 * @returns The groups by key, each in input order and never empty.
 */
export function groupBy<Value>(
  values: readonly Value[],
  keysOf: (value: Value) => Iterable<string>,
): Map<string, [Value, ...Value[]]> {
  const groups = new Map<string, [Value, ...Value[]]>();
  for (const value of values) {
    for (const key of keysOf(value)) {
      const group = groups.get(key);
      if (group) {
        group.push(value);
      } else {
        groups.set(key, [value]);
      }
    }
  }
  return groups;
}
