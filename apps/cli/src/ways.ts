import { itemWays } from '@r0cksolid/emerald-core';
import { defineCommand } from './command.ts';
import { formatWays } from './format-ways.ts';

/**
 * `emerald ways <item>...`: prints every way to get the item, as text or, with `--json`,
 * exactly as the ways query answers it.
 */
export const ways = defineCommand({
  name: 'ways',
  summary: 'Print every way to get an item.',
  argument: { name: 'item', variadic: true },
  examples: ['emerald ways sharp 7', 'emerald ways aspect of the end --json'],
  options: {
    json: {
      type: 'boolean',
      description: "Print the ways query's answer as JSON.",
    },
  },
  async run({ values, argument, catalog, item }) {
    const found = item(argument);
    const answer = itemWays(catalog, found.id);
    console.log(
      values.json
        ? JSON.stringify(answer, null, 2)
        : formatWays(found.id, answer, catalog),
    );
  },
});
