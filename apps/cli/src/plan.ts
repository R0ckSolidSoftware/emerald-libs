import { itemPlan } from '@r0cksolid/emerald-core';
import { defineCommand, wholeNumber } from './command.ts';
import { formatPlan } from './format-plan.ts';

/**
 * `emerald plan <item>...`: prints the plan to get a count of an item, what it takes, needs
 * and gathers first and its steps last, as text or, with `--json`, exactly as the plan
 * query answers.
 */
export const plan = defineCommand({
  name: 'plan',
  summary: 'Plan every step to get an item.',
  argument: { name: 'item', variadic: true },
  examples: [
    'emerald plan terminator',
    'emerald plan refined diamond --count 2',
  ],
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
