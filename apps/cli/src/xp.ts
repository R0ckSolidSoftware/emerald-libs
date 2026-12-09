import { xpForLevel, xpToLevel } from '@r0cksolid/emerald-core';
import { UsageError, defineCommand, wholeNumber } from './command.ts';
import { number } from './format-ways.ts';

/**
 * The names `xp` takes, by their lower case, as it prints them: Catacombs and the five
 * dungeon classes, which all level on the Catacombs curve.
 */
const CURVE_NAMES = new Map(
  ['Catacombs', 'Healer', 'Mage', 'Berserk', 'Archer', 'Tank'].map((name) => [
    name.toLowerCase(),
    name,
  ]),
);

/**
 * `emerald xp <curve>`: prints the XP from a level, or from a total XP, to a level of
 * Catacombs or a dungeon class, as text or, with `--json`, exactly as `xpToLevel` answers.
 */
export const xp = defineCommand({
  name: 'xp',
  summary: 'Print the XP from one Catacombs or class level to another.',
  argument: {
    name: 'curve',
    parse(text) {
      const name = CURVE_NAMES.get(text.toLowerCase());
      if (name === undefined) {
        throw new UsageError(
          `has no curve "${text}"; it takes catacombs, healer, mage, berserk, archer or tank.`,
        );
      }
      return name;
    },
  },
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
    // check rejected a missing --to, which the option types can't know.
    const to = values.to ?? 0;
    const curve = catalog.catacombs;
    const answer = xpToLevel(
      curve,
      values.xp ?? xpForLevel(curve, values.from ?? 0),
      to,
    );
    if (values.json) {
      console.log(JSON.stringify(answer, null, 2));
      return;
    }
    const { from, xp } = answer;
    const progress =
      values.xp === undefined
        ? ''
        : ` (${number(from.xpIntoLevel)} / ${number(from.xpForNextLevel)} XP)`;
    console.log(
      `${argument} ${from.level}${progress} → ${to}: ${number(xp)} XP`,
    );
  },
});
