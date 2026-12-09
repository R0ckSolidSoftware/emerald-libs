import { slayerGoal } from '@r0cksolid/emerald-core';
import type { ItemCatalog } from '@r0cksolid/emerald-core';
import { UsageError, defineCommand, wholeNumber } from './command.ts';
import { formatSlayer } from './format-slayer.ts';

/**
 * The slayer an argument names: its id, such as `zombie`, or its boss's shown name, such
 * as `revenant horror`, with or without capitals.
 *
 * @throws Error naming every slayer, by boss and id, when the argument names none.
 */
function findSlayer(catalog: ItemCatalog, query: string) {
  const wanted = query.toLowerCase();
  const record = catalog.slayers.find(
    ({ id, name }) => id === wanted || name.toLowerCase() === wanted,
  );
  if (!record) {
    throw new Error(
      [
        `no slayer is named "${query}". The slayers are:`,
        ...catalog.slayers.map(({ id, name }) => `  ${name}  ${id}`),
      ].join('\n'),
    );
  }
  return record;
}

/**
 * `emerald slayer <slayer>...`: prints how many bosses of each tier, and what they cost,
 * take a slayer from some XP to a level, as text or, with `--json`, exactly as the slayer
 * goal query answers.
 */
export const slayer = defineCommand({
  name: 'slayer',
  summary: 'Count the bosses and cost to reach a slayer level.',
  argument: { name: 'slayer', variadic: true },
  examples: [
    'emerald slayer zombie --level 7',
    'emerald slayer sven packmaster --xp 12000',
  ],
  options: {
    json: {
      type: 'boolean',
      description: "Print the slayer goal query's answer as JSON.",
    },
    // No parseArgs default: the highest level depends on the slayer.
    level: {
      type: 'string',
      value: 'n',
      parse: wholeNumber(1),
      description: "The level to reach (default: the slayer's highest).",
    },
    xp: {
      type: 'string',
      value: 'n',
      default: '0',
      parse: wholeNumber(0),
      description: 'The slayer XP already earned.',
    },
  },
  async run({ values, argument, catalog }) {
    const record = findSlayer(catalog, argument);
    const highest = record.levels.length;
    const level = values.level ?? highest;
    if (level > highest) {
      throw new UsageError(
        `--level must be at most ${highest} for ${record.name}, not ${level}.`,
      );
    }
    const answer = slayerGoal(catalog, record.id, { xp: values.xp, level });
    console.log(
      values.json
        ? JSON.stringify(answer, null, 2)
        : formatSlayer(record, answer, catalog),
    );
  },
});
