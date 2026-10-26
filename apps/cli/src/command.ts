// What every `grind` subcommand shares: parsing its arguments, `--snapshot` and loading
// the catalog, the unknown-id error, and `--help`. A command declares its argument and
// options once with defineCommand, and its own code only answers the request.
import { resolve } from 'node:path';
import { parseArgs, type ParseArgsOptionDescriptor } from 'node:util';
import type { ItemCatalog } from '@grind/core';
import { COMMITTED_DATA_DIRECTORY, loadItemCatalog } from '@grind/core/loader';

/** The exit codes every command uses, as `--help` lists them. */
export const EXIT_CODES: readonly string[] = [
  '0  success',
  "1  the request can't be answered, such as an unknown id or an unreadable snapshot",
  '2  a usage error',
];

/** A command's option: its `parseArgs` config, and how `--help` describes it. */
type OptionSpec = ParseArgsOptionDescriptor & {
  readonly description: string;
  /** The value's name in `--help`, such as `dir` for `--snapshot <dir>`. */
  readonly value?: string;
};

/** The options every command takes. */
const SHARED_OPTIONS = {
  snapshot: {
    type: 'string',
    value: 'dir',
    description: 'Load this snapshot directory instead of the committed one.',
  },
  help: { type: 'boolean', short: 'h', description: 'Show this help.' },
} as const satisfies Record<string, OptionSpec>;

/** A usage error: grind prints it with a pointer to the command's `--help` and exits 2. */
export class UsageError extends Error {}

/** What a command's `run` gets: its parsed options, its argument, and the catalog. */
type Context<Options extends Record<string, OptionSpec>> = {
  readonly values: ReturnType<
    typeof parseArgs<{ options: Options & typeof SHARED_OPTIONS }>
  >['values'];
  /** The command's argument; a variadic one is its words joined with spaces. */
  readonly argument: string;
  readonly catalog: ItemCatalog;
  /** The item with this id; an unknown id throws an error naming it, which exits 1. */
  readonly item: (id: string) => NonNullable<ReturnType<ItemCatalog['item']>>;
};

/** A subcommand, as `main.ts` runs it. */
export type Command = {
  readonly name: string;
  /** One line for `grind --help`. */
  readonly summary: string;
  /**
   * Answers the request, or throws: a {@link UsageError} exits 2, and anything else,
   * such as an unknown id or an unreadable snapshot, exits 1.
   */
  readonly run: (args: readonly string[]) => Promise<void>;
};

/**
 * Declares a subcommand. The returned command parses its arguments, prints `--help`,
 * loads the catalog from `--snapshot` or the committed snapshot, and then calls `run`.
 *
 * @param spec - The command's name, summary, its one argument (several words when
 * `variadic`), its own options, and what it does with them.
 */
export function defineCommand<
  const Options extends Record<string, OptionSpec>,
>(spec: {
  readonly name: string;
  readonly summary: string;
  readonly argument: { readonly name: string; readonly variadic?: boolean };
  readonly options: Options;
  readonly run: (context: Context<Options>) => Promise<void>;
}): Command {
  const options = { ...spec.options, ...SHARED_OPTIONS };
  const usage = `Usage: grind ${spec.name} <${spec.argument.name}>${spec.argument.variadic ? '...' : ''} [options]`;
  const help = [
    usage,
    '',
    spec.summary,
    '',
    'Options:',
    ...Object.entries(options).map(([name, option]) => {
      const flag = [
        ...('short' in option ? [`-${option.short},`] : []),
        `--${name}${'value' in option ? ` <${option.value}>` : ''}`,
      ].join(' ');
      return `  ${flag.padEnd(20)}${option.description}`;
    }),
    '',
    'Exit codes:',
    ...EXIT_CODES.map((line) => `  ${line}`),
  ].join('\n');

  return {
    name: spec.name,
    summary: spec.summary,
    async run(args) {
      let parsed;
      try {
        parsed = parseArgs({
          args: [...args],
          options,
          allowPositionals: true,
        });
      } catch (error) {
        throw new UsageError(
          error instanceof Error ? error.message : String(error),
        );
      }
      const { values, positionals } = parsed;
      // parseArgs' value types can't resolve while Options is generic; the shared
      // options are always in the config, so these two are always typed this way.
      const shared = values as { help?: boolean; snapshot?: string };
      if (shared.help) {
        console.log(help);
        return;
      }
      const [first, ...rest] = positionals;
      if (first === undefined)
        throw new UsageError(`missing <${spec.argument.name}>.`);
      if (rest.length > 0 && !spec.argument.variadic)
        throw new UsageError(`unexpected argument "${rest[0]}".`);
      if (shared.snapshot === '')
        throw new UsageError('--snapshot needs a directory.');

      // `pnpm grind` runs from the repository root; INIT_CWD is where it was typed.
      const directory = resolve(
        process.env['INIT_CWD'] ?? process.cwd(),
        shared.snapshot ?? COMMITTED_DATA_DIRECTORY,
      );
      const catalog = await loadItemCatalog(directory, null);
      await spec.run({
        values,
        argument: positionals.join(' '),
        catalog,
        item: (id) => {
          const item = catalog.item(id);
          if (!item) throw new Error(`no item has the id "${id}".`);
          return item;
        },
      });
    },
  };
}
