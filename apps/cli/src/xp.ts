import { levelGoal, xpForLevel } from '@r0cksolid/emerald-core';
import { UsageError, defineCommand, wholeNumber, xpAmount } from './command.ts';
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
 * `emerald xp <curve>`: prints the XP that takes Catacombs or a dungeon class from some XP
 * to a level, worded as `emerald slayer` words a goal, or, with `--json`, exactly as the
 * level goal query answers. It starts from `--xp`, or from the start of the level `--from`
 * gives, and aims for `--level`, or else the level after the one it starts in.
 */
export const xp = defineCommand({
  name: 'xp',
  summary: 'Count the XP to reach a Catacombs or class level.',
  argument: {
    name: 'curve',
    parse(text) {
      const name = CURVE_NAMES.get(text.toLowerCase());
      if (name === undefined) {
        // Listed as `catacombs, healer, … or tank`, and only here: every command loads this
        // module, and starting up Intl takes longer than the rest of it.
        const names = new Intl.ListFormat('en', { type: 'disjunction' }).format(
          CURVE_NAMES.keys(),
        );
        throw new UsageError(`has no curve "${text}"; it takes ${names}.`);
      }
      return name;
    },
  },
  examples: [
    'emerald xp healer --from 34',
    'emerald xp catacombs --xp 12345678',
    'emerald xp catacombs --from 32 --level 40',
  ],
  options: {
    json: {
      type: 'boolean',
      description: "Print the level goal query's answer as JSON.",
    },
    // No parseArgs defaults for these: --level's depends on where the goal starts, and
    // --xp and --from must be told apart from not being given.
    xp: {
      type: 'string',
      value: 'n',
      parse: xpAmount,
      description: 'The XP already earned (default: 0).',
    },
    from: {
      type: 'string',
      value: 'level',
      parse: wholeNumber(0),
      description: 'Start from the start of this level, in place of --xp.',
    },
    level: {
      type: 'string',
      value: 'n',
      parse: wholeNumber(0),
      description: 'The level to reach (default: the next one).',
    },
  },
  check({ xp: earned, from }) {
    if (earned !== undefined && from !== undefined) {
      throw new UsageError(
        '--from and --xp both say where to start; give one.',
      );
    }
  },
  async run({ values, argument, catalog }) {
    const curve = catalog.catacombs;
    const goal = levelGoal(curve, {
      xp: values.xp ?? xpForLevel(curve, values.from ?? 0),
      level: values.level,
    });
    if (values.json) {
      console.log(JSON.stringify(goal, null, 2));
      return;
    }
    const target = `${argument} ${goal.level}`;
    const start =
      goal.start.level === 0
        ? `${number(goal.xp)} XP`
        : `${number(goal.xp)} XP (${argument} ${goal.start.level})`;
    console.log(
      goal.xpNeeded === 0
        ? `${start} already reaches ${target}.`
        : `${number(goal.xpNeeded)} XP to ${target}, from ${start}`,
    );
  },
});
