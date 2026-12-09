import { levelForXp, xpForLevel } from '@r0cksolid/emerald-core';
import { UsageError, defineCommand, wholeNumber } from './command.ts';
import { number } from './format-ways.ts';

/**
 * `emerald xp <curve>`: prints the XP from a level, or from a total XP, to a level, as text
 * or, with `--json`, as `{ from, to, xp }`: `from` is where the start stands as `levelForXp`
 * answers it, and `xp` is what reaching `to` still takes, 0 once it is reached. Catacombs
 * is the only curve; the five dungeon classes level on it too.
 */
export const xp = defineCommand({
  name: 'xp',
  summary: 'Print the XP from one Catacombs or class level to another.',
  argument: { name: 'curve' },
  examples: [
    'emerald xp catacombs --from 32 --to 40',
    'emerald xp catacombs --xp 12345678 --to 40',
  ],
  options: {
    json: {
      type: 'boolean',
      description: 'Print the answer as JSON.',
    },
    to: {
      type: 'string',
      value: 'level',
      parse: wholeNumber(0),
      description: 'The level to reach.',
    },
    // No parseArgs default, so giving it with --xp can be told apart.
    from: {
      type: 'string',
      value: 'level',
      parse: wholeNumber(0),
      description: 'The level to start from (default: 0).',
    },
    xp: {
      type: 'string',
      value: 'total',
      parse: wholeNumber(0),
      description: 'The total XP to start from, in place of --from.',
    },
  },
  check({ to, from, xp: total }) {
    if (to === undefined) {
      throw new UsageError('needs --to <level>.');
    }
    if (from !== undefined && total !== undefined) {
      throw new UsageError('takes --from or --xp, not both.');
    }
  },
  async run({ values, argument, catalog }) {
    if (argument.toLowerCase() !== 'catacombs') {
      throw new UsageError(
        `has no curve "${argument}"; the only one is catacombs, which the classes share.`,
      );
    }
    // check rejected a missing --to, which the option types can't know.
    const to = values.to ?? 0;
    const curve = catalog.catacombs;
    const start = values.xp ?? xpForLevel(curve, values.from ?? 0);
    const from = levelForXp(curve, start);
    const needed = Math.max(0, xpForLevel(curve, to) - start);
    if (values.json) {
      console.log(JSON.stringify({ from, to, xp: needed }, null, 2));
      return;
    }
    const progress =
      values.xp === undefined
        ? ''
        : ` (${number(from.xpIntoLevel)} / ${number(from.xpForNextLevel)} XP)`;
    console.log(
      `Catacombs ${from.level}${progress} → ${to}: ${number(needed)} XP`,
    );
  },
});
