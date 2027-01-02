import { xpForLevel } from '@r0cksolid/emerald-core/levels'
import { UsageError, defineCommand, readOption, wholeNumber, xpAmount } from './command.ts'
import { number } from '../text/format-ways.ts'
import { CURVE_NAMES } from '../text/level-names.ts'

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
      const name = CURVE_NAMES.get(text.toLowerCase())
      if (name === undefined) {
        // Listed as `catacombs, healer, … or tank`, and only here: every command loads this
        // module, and starting up Intl takes longer than the rest of it.
        const names = new Intl.ListFormat('en', { type: 'disjunction' }).format(CURVE_NAMES.keys())
        throw new UsageError(`has no curve "${text}"; it takes ${names}.`)
      }
      return name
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
      description: 'The XP already earned (default: 0).',
    },
    from: {
      type: 'string',
      value: 'level',
      description: 'Start from the start of this level, in place of --xp.',
    },
    level: {
      type: 'string',
      value: 'n',
      description: 'The level to reach (default: the next one).',
    },
  },
  read({ json, ...given }) {
    const earned = readOption(given, 'xp', xpAmount)
    const from = readOption(given, 'from', wholeNumber(0))
    const level = readOption(given, 'level', wholeNumber(0))
    if (earned !== undefined && from !== undefined) {
      throw new UsageError('--from and --xp both say where to start; give one.')
    }
    return { json, xp: earned, from, level }
  },
  async run({ values, argument, catalog }) {
    const { catacombs, catacombsGoal } = catalog.levels
    const goal = catacombsGoal({
      xp: values.xp ?? xpForLevel(catacombs(), values.from ?? 0),
      level: values.level,
    })
    if (values.json) {
      console.log(JSON.stringify(goal, null, 2))
      return
    }
    const target = `${argument} ${goal.level}`
    const start =
      goal.start.level === 0 ? `${number(goal.xp)} XP` : `${number(goal.xp)} XP (${argument} ${goal.start.level})`
    console.log(
      goal.xpNeeded === 0
        ? `${start} already reaches ${target}.`
        : `${number(goal.xpNeeded)} XP to ${target}, from ${start}`,
    )
  },
})
