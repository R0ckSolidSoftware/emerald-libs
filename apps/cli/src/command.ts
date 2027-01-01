// What every `emerald` subcommand shares: parsing its arguments, `--snapshot`, `--levels` and
// loading the catalog, finding the item an argument names, and `--help`. A command declares
// its argument and options once with defineCommand, and its own code only answers the request.
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import type { ParseArgsOptionDescriptor } from 'node:util'
import { LEVEL_STYLES, isLevelStyle } from '@r0cksolid/emerald-core'
import type { ItemCatalog, RelatedItem } from '@r0cksolid/emerald-core'
import { committedDataDirectory, loadItemCatalog } from '@r0cksolid/emerald-core/loader'
import { resolveItem } from './resolve-item.ts'
import { readSettings } from './settings.ts'

/** The exit codes every command uses, as `--help` lists them. */
export const EXIT_CODES: ReadonlyArray<string> = [
  '0  success',
  "1  the request can't be answered, such as an unknown item or an unreadable snapshot",
  '2  a usage error',
]

/** A help text's examples, under their heading, one command line each. */
export const examplesHelp = (examples: ReadonlyArray<string>) => [
  'Examples:',
  ...examples.map((example) => `  ${example}`),
]

/** A command's option: its `parseArgs` config, and how `--help` describes it. */
type OptionSpec = ParseArgsOptionDescriptor & {
  readonly description: string
  /** The value's name in `--help`, such as `dir` for `--snapshot <dir>`. */
  readonly value?: string
}

/** The options every command takes. */
const SHARED_OPTIONS = {
  snapshot: {
    type: 'string',
    value: 'dir',
    description: 'Load this snapshot directory instead of the committed one.',
  },
  levels: {
    type: 'string',
    value: 'style',
    description: `Write levels as ${LEVEL_STYLES.join(' or ')}, over the saved setting.`,
  },
  help: { type: 'boolean', short: 'h', description: 'Show this help.' },
} as const satisfies Record<string, OptionSpec>

/** A usage error: emerald prints it with a pointer to the command's `--help` and exits 2. */
export class UsageError extends Error {}

/** A caught value's message without its stack trace, which adds only noise for a user. */
export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

/**
 * Reads a string option's value as what the command uses, such as a number. A command calls
 * it in its `read` step.
 *
 * @param values - The command's option values.
 * @param name - The option to read; one not given stays `undefined`.
 * @param parse - Turns the value into the result, or throws a {@link UsageError}, whose
 * message follows the option's name: `--limit must be …`.
 */
export function readOption<Name extends string, Result>(
  values: Readonly<Record<Name, string>>,
  name: Name,
  parse: (text: string) => Result,
): Result
export function readOption<Name extends string, Result>(
  values: Readonly<Partial<Record<Name, string | undefined>>>,
  name: Name,
  parse: (text: string) => Result,
): Result | undefined
export function readOption<Name extends string, Result>(
  values: Readonly<Partial<Record<Name, string | undefined>>>,
  name: Name,
  parse: (text: string) => Result,
) {
  const text = values[name]
  if (text === undefined) {
    return undefined
  }
  try {
    return parse(text)
  } catch (error) {
    // Only a bad value is the user's mistake; anything else is a bug, exit 1.
    throw error instanceof UsageError ? new UsageError(`--${name} ${error.message}`) : error
  }
}

/**
 * Parses a whole number of at least `min`, for an option such as `--limit`. A number
 * too large to hold exactly is rejected too.
 *
 * @param min - The smallest value allowed.
 * @returns A parser for {@link readOption}.
 */
export const wholeNumber = (min: number) => (text: string) => {
  const value = Number(text)
  if (!/^[0-9]+$/.test(text) || value < min) {
    throw new UsageError(`must be a whole number of at least ${min}, not "${text}".`)
  }
  if (!Number.isSafeInteger(value)) {
    throw new UsageError(`must be at most ${Number.MAX_SAFE_INTEGER.toLocaleString('en')}, not "${text}".`)
  }
  return value
}

/**
 * Parses an XP total, a whole number of at least 0, plain or with commas between groups of
 * three digits as the commands print it, such as `12,345,678`. A misplaced comma is
 * rejected, so a typo is not read as another number.
 */
export const xpAmount = (text: string) =>
  wholeNumber(0)(/^\d{1,3}(,\d{3})+$/.test(text) ? text.replaceAll(',', '') : text)

/** Parses a whole number within a range another module owns, such as the core's game rules. */
export const wholeNumberIn =
  ({ min, max }: { readonly min: number; readonly max: number }) =>
  (text: string) => {
    if (!/^[0-9]+$/.test(text) || Number(text) < min || Number(text) > max) {
      throw new UsageError(`must be a whole number from ${min} to ${max}, not "${text}".`)
    }
    return Number(text)
  }

/** How a command's arguments are parsed: its own options and the shared ones. */
type Config<Options extends Record<string, OptionSpec>> = {
  args: Array<string>
  options: Options & typeof SHARED_OPTIONS
  allowPositionals: true
}

/** A command's option values, as `parseArgs` gives them. */
type Values<Options extends Record<string, OptionSpec>> = ReturnType<typeof parseArgs<Config<Options>>>['values']

/** What a command's `run` gets: what it read from its options, its argument, and the catalog. */
type Context<Read> = {
  readonly values: Read
  /**
   * The command's argument, as its `parse` step returns it, or else as given; a variadic
   * one is its words joined with spaces.
   */
  readonly argument: string
  readonly catalog: ItemCatalog
  /**
   * The item an argument names by id or name, as summaries show it, so an enchanted book
   * is named by its enchantment and level, not "Enchanted Book". {@link resolveItem} states
   * the rules; an argument that names no one item throws an error listing candidates,
   * which exits 1.
   */
  readonly item: (query: string) => RelatedItem
}

/** A subcommand, as `run.ts` runs it. */
export type Command = {
  readonly name: string
  /** One line for `emerald --help`. */
  readonly summary: string
  /**
   * Whole command lines that run as written, its own `--help` printing them all and
   * `emerald --help` the first. One that takes an item names it by name.
   */
  readonly examples: readonly [string, ...Array<string>]
  /**
   * Answers the request, or throws: a {@link UsageError} exits 2, and anything else,
   * such as an unknown item or an unreadable snapshot, exits 1.
   */
  readonly run: (args: ReadonlyArray<string>) => Promise<void>
}

/**
 * Declares a subcommand. The returned command parses its arguments, prints `--help`,
 * runs the argument's `parse` step and the command's `read` step, loads the catalog from
 * `--snapshot` or the committed snapshot, in the level style of `--levels` or the saved
 * setting, and then calls `run`. Everything before the load rejects bad input as a usage
 * error even when the snapshot can't be read.
 *
 * @param spec - The command's name, summary, its one argument (several words when
 * `variadic`), its examples, its own options, and what it does with them.
 */
export function defineCommand<const Options extends Record<string, OptionSpec>, Read>(spec: {
  readonly name: string
  readonly summary: string
  readonly argument: {
    readonly name: string
    readonly variadic?: boolean
    /**
     * Checks the argument before the catalog loads, and returns it as `run` takes it,
     * such as a curve's shown name, or throws a {@link UsageError}, whose message follows
     * the command's name. Leave it out for an argument only the catalog can read, such as
     * an item.
     */
    readonly parse?: (text: string) => string
  }
  readonly examples: Command['examples']
  readonly options: Options
  /**
   * Turns the option values into what `run` takes, with {@link readOption} for a value that
   * isn't used as text, and rejects a bad value or combination with a {@link UsageError}. It
   * runs before the catalog loads, so a usage error shows even when the snapshot can't be
   * read.
   */
  readonly read: (values: Values<Options>) => Read
  readonly run: (context: Context<Read>) => Promise<void>
}): Command {
  const options = { ...spec.options, ...SHARED_OPTIONS }
  const usage = `Usage: emerald ${spec.name} <${spec.argument.name}>${spec.argument.variadic ? '...' : ''} [options]`
  const help = [
    usage,
    '',
    ...examplesHelp(spec.examples),
    '',
    spec.summary,
    '',
    'Options:',
    ...Object.entries(options).map(([name, option]) => {
      const flag = [
        ...('short' in option ? [`-${option.short},`] : []),
        `--${name}${'value' in option ? ` <${option.value}>` : ''}`,
      ].join(' ')
      const fallback = 'default' in option ? ` (default: ${String(option.default)})` : ''
      return `  ${flag.padEnd(20)}${option.description}${fallback}`
    }),
    '',
    'Exit codes:',
    ...EXIT_CODES.map((line) => `  ${line}`),
  ].join('\n')

  return {
    name: spec.name,
    summary: spec.summary,
    examples: spec.examples,
    async run(args) {
      let parsed
      try {
        parsed = parseArgs<Config<Options>>({
          args: [...args],
          options,
          allowPositionals: true,
        })
      } catch (error) {
        throw new UsageError(messageOf(error))
      }
      const { values, positionals } = parsed
      // parseArgs' value types can't resolve while Options is generic; the shared
      // options are always in the config, so they are always typed this way.
      const shared = values as {
        help?: boolean
        snapshot?: string
        levels?: string
      }
      if (shared.help) {
        console.log(help)
        return
      }
      const [first, ...rest] = positionals
      if (first === undefined) {
        throw new UsageError(`missing <${spec.argument.name}>.`)
      }
      if (rest.length > 0 && !spec.argument.variadic) {
        throw new UsageError(`unexpected argument "${rest[0]}".`)
      }
      const text = positionals.join(' ')
      const argument = spec.argument.parse?.(text) ?? text
      if (shared.snapshot === '') {
        throw new UsageError('--snapshot needs a directory.')
      }
      if (shared.levels !== undefined && !isLevelStyle(shared.levels)) {
        throw new UsageError(`--levels must be ${LEVEL_STYLES.join(' or ')}, not "${shared.levels}".`)
      }
      const read = spec.read(values)

      const directory = resolve(shared.snapshot ?? committedDataDirectory())
      // Passing --levels skips the file, so a script that pins its style can't be stopped
      // by a bad one.
      const levels = shared.levels ?? (await readSettings()).levels
      const catalog = await loadItemCatalog(directory, null, { levels })
      await spec.run({
        values: read,
        argument,
        catalog,
        item: (query) => resolveItem(catalog, query),
      })
    },
  }
}
