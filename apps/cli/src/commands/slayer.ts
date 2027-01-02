import type { ItemCatalog } from '@r0cksolid/emerald-core'
import { slayerLevel } from '@r0cksolid/emerald-core/levels'
import { UsageError, defineCommand, readOption, wholeNumber, xpAmount } from './command.ts'
import { formatSlayer } from '../text/format-slayer.ts'

/**
 * The slayer an argument names: its id, such as `zombie`, or its boss's shown name, such
 * as `revenant horror`, with or without capitals.
 *
 * @throws Error naming every slayer, by boss and id, when the argument names none.
 */
function findSlayer(catalog: ItemCatalog, query: string) {
  const wanted = query.toLowerCase()
  const slayers = catalog.levels.slayers()
  const record = slayers.find(({ id, name }) => id === wanted || name.toLowerCase() === wanted)
  if (!record) {
    throw new Error(
      [`no slayer is named "${query}". The slayers are:`, ...slayers.map(({ id, name }) => `  ${name}  ${id}`)].join(
        '\n',
      ),
    )
  }
  return record
}

/** Throws a usage error unless an option's value is at most `highest` for this slayer. */
function checkAtMost(option: string, value: number | undefined, highest: number, name: string) {
  if (value !== undefined && value > highest) {
    throw new UsageError(`--${option} must be at most ${highest} for ${name}, not ${value}.`)
  }
}

/**
 * `emerald slayer <slayer>...`: prints how many bosses of each tier, and what they cost,
 * take a slayer from some XP to a level, as text or, with `--json`, exactly as the slayer
 * goal query answers. It starts from `--xp`, or from the start of the level `--from`
 * gives, and aims for `--level`, or else the level after the one it starts in, or the
 * highest once that is reached. `--tier` keeps one tier's row of the text.
 */
export const slayer = defineCommand({
  name: 'slayer',
  summary: 'Count the bosses and cost to reach a slayer level.',
  argument: { name: 'slayer', variadic: true },
  examples: [
    'emerald slayer zombie --xp 12000',
    'emerald slayer sven packmaster --from 6 --tier 3',
    'emerald slayer zombie --level 9',
  ],
  options: {
    json: {
      type: 'boolean',
      description: "Print the slayer goal query's answer as JSON.",
    },
    // No parseArgs defaults for these: --level's depends on where the goal starts, and
    // --xp and --from must be told apart from not being given.
    xp: {
      type: 'string',
      value: 'n',
      description: 'The slayer XP already earned (default: 0).',
    },
    from: {
      type: 'string',
      value: 'level',
      description: 'Start from the start of this level, in place of --xp.',
    },
    level: {
      type: 'string',
      value: 'n',
      description: 'The level to reach (default: the next one, or the highest).',
    },
    tier: {
      type: 'string',
      value: 'n',
      description: "Print only this tier's row.",
    },
  },
  read({ json, ...given }) {
    const xp = readOption(given, 'xp', xpAmount)
    const from = readOption(given, 'from', wholeNumber(0))
    const level = readOption(given, 'level', wholeNumber(1))
    const tier = readOption(given, 'tier', wholeNumber(1))
    if (xp !== undefined && from !== undefined) {
      throw new UsageError('--from and --xp both say where to start; give one.')
    }
    if (tier !== undefined && json) {
      throw new UsageError('--tier applies to text output; the JSON answer lists every tier.')
    }
    return { json, xp, from, level, tier }
  },
  async run({ values, argument, catalog }) {
    const record = findSlayer(catalog, argument)
    const { levels, tiers, name } = record
    checkAtMost('from', values.from, levels.length, name)
    checkAtMost('level', values.level, levels.length, name)
    checkAtMost('tier', values.tier, tiers.length, name)
    // Level 0 has no total of its own: it starts at 0 XP.
    const xp = values.from === undefined ? (values.xp ?? 0) : (levels[values.from - 1] ?? 0)
    const level = values.level ?? Math.min(slayerLevel(record, xp) + 1, levels.length)
    const answer = catalog.levels.slayerGoal(record.id, { xp, level })
    if (values.json) {
      console.log(JSON.stringify(answer, null, 2))
      return
    }
    const shown = answer.tiers.filter(({ tier }) => values.tier === undefined || tier === values.tier)
    console.log(formatSlayer(record, { ...answer, tiers: shown }, catalog))
  },
})
