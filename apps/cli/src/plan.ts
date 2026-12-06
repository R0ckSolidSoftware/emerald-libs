import {
  FORGE_SLOTS,
  QUICK_FORGE_LEVELS,
  itemPlan,
} from '@r0cksolid/emerald-core';
import {
  UsageError,
  defineCommand,
  wholeNumber,
  wholeNumberIn,
} from './command.ts';
import { formatPlan } from './format-plan.ts';

/**
 * `emerald plan <item>...`: prints the plan to get a count of an item, what it takes, needs
 * and gathers first and its steps last, as text or, with `--json`, exactly as the plan
 * query answers. `--slots` adds the forge time to the text, as `formatPlan` states.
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
    slots: {
      type: 'string',
      value: 'n',
      parse: wholeNumberIn(FORGE_SLOTS),
      description: 'Add the forge time for a Forge with this many slots.',
    },
    // No parseArgs default, so giving it without --slots can be told apart.
    'quick-forge': {
      type: 'string',
      value: 'n',
      parse: wholeNumberIn(QUICK_FORGE_LEVELS),
      description: 'With --slots, the Quick Forge level (default: 0).',
    },
    cole: {
      type: 'boolean',
      description: "With --slots, Cole's Molten Forge perk is active.",
    },
  },
  check({ slots, 'quick-forge': quickForge, cole, json }) {
    if (slots === undefined && (quickForge !== undefined || cole)) {
      throw new UsageError(
        `${quickForge !== undefined ? '--quick-forge' : '--cole'} needs --slots.`,
      );
    }
    if (slots !== undefined && json) {
      throw new UsageError(
        "--slots, --quick-forge and --cole apply to text output; for JSON, forgeTime in @r0cksolid/emerald-core answers a plan's forge time.",
      );
    }
  },
  async run({ values, argument, catalog, item }) {
    const { slots, 'quick-forge': quickForge, cole } = values;
    const found = item(argument);
    const answer = itemPlan(catalog, found.id, values.count);
    const forge =
      slots === undefined
        ? undefined
        : { slots, quickForge: quickForge ?? 0, cole: cole ?? false };
    console.log(
      values.json
        ? JSON.stringify(answer, null, 2)
        : formatPlan(found.id, values.count, answer, catalog, forge),
    );
  },
});
