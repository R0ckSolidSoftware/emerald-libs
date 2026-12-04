import { itemPlan } from '@r0cksolid/emerald-core';
import { defineCommand, wholeNumber } from './command.ts';
import { formatPlan } from './format-plan.ts';

/**
 * `emerald plan <item>...`: prints the steps to get a count of an item, the materials they
 * stop at and the totals, as text or, with `--json`, exactly as the plan query answers.
 */
export const plan = defineCommand({
  name: 'plan',
  summary: 'Plan every step to get an item.',
  argument: { name: 'item', variadic: true },
  options: {
    json: {
      type: 'boolean',
      description: "Print the plan query's answer as JSON.",
    },
    count: {
      type: 'string',
      value: 'n',
      default: '1',
      parse: wholeNumber(1),
      description: 'How many of the item to plan for.',
    },
  },
  async run({ values, argument, catalog, item }) {
    const found = item(argument);
    const answer = itemPlan(catalog, found.id, values.count);
    console.log(
      values.json
        ? JSON.stringify(answer, null, 2)
        : formatPlan(found.id, values.count, answer, catalog),
    );
  },
});
