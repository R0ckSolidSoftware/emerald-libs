// The CLI's command table: `emerald <command> [arguments]`. Each subcommand is one module listed
// here, and all but `config` are declared with defineCommand. It also starts the interactive
// mode, which bare `emerald` in a terminal opens instead.
import {
  committedDataDirectory,
  loadItemCatalog,
} from '@r0cksolid/emerald-core/loader';
import manifest from '../package.json' with { type: 'json' };
import { EXIT_CODES, examplesHelp, messageOf, UsageError } from './command.ts';
import type { Command, LoadCatalog } from './command.ts';
import { config } from './config.ts';
import { greenhouse } from './greenhouse.ts';
import { plan } from './plan.ts';
import { search } from './search.ts';
import { slayer } from './slayer.ts';
import { readSettings } from './settings.ts';
import { ways } from './ways.ts';
import { xp } from './xp.ts';

const COMMANDS: ReadonlyMap<string, Command> = new Map(
  [search, ways, plan, greenhouse, slayer, xp, config].map((command) => [
    command.name,
    command,
  ]),
);

const nameWidth =
  Math.max(...[...COMMANDS.keys()].map((name) => name.length)) + 2;
// `emerald --help`. Its examples are each command's first, so every example has one owner.
const usage = [
  'Usage: emerald <command> [arguments]',
  '',
  'Commands:',
  ...[...COMMANDS.values()].map(
    ({ name, summary }) => `  ${name.padEnd(nameWidth)}${summary}`,
  ),
  '',
  'Options:',
  `  ${'--version'.padEnd(nameWidth)}Print the installed version.`,
  `  ${'-h, --help'.padEnd(nameWidth)}Show this help.`,
  '',
  ...examplesHelp([...COMMANDS.values()].map(({ examples }) => examples[0])),
  '',
  'Run emerald with no command in a terminal to browse items interactively.',
  "Run 'emerald <command> --help' for a command's examples, arguments and options.",
  '',
  'Exit codes:',
  ...EXIT_CODES.map((line) => `  ${line}`),
].join('\n');

/** Loads the data that ships with the core, without generated images. */
const loadShipped: LoadCatalog = (options) =>
  loadItemCatalog(committedDataDirectory(), null, options);

/**
 * Runs `emerald` with the arguments after the program name, printing to the console.
 * `main.ts` calls it for the real command; tests call it in-process.
 *
 * @param argv - The arguments.
 * @param load - Loads the catalog to answer from; a test passes one over other data.
 * @returns The exit code: 0 success, 1 an unanswerable request, 2 a usage error.
 */
export async function run(
  argv: readonly string[],
  load: LoadCatalog = loadShipped,
): Promise<number> {
  const [name, ...args] = argv;
  const command = name === undefined ? undefined : COMMANDS.get(name);
  if (name === undefined && process.stdin.isTTY && process.stdout.isTTY) {
    try {
      const { levels } = await readSettings();
      const catalog = await load({ levels });
      // Loaded only here, so a subcommand never loads the terminal library.
      const { runInteractive } = await import('./interactive/terminal.ts');
      const { questFile } = await import('./interactive/quest-file.ts');
      const result = await runInteractive(catalog, questFile);
      if (result) {
        console.error(
          `emerald: your last changes were not saved. ${messageOf(result.unsaved)}`,
        );
      }
      return 0;
    } catch (error) {
      console.error(`emerald: ${messageOf(error)}`);
      return 1;
    }
  }
  if (name === '--help' || name === '-h') {
    console.log(usage);
    return 0;
  }
  if (name === '--version') {
    console.log(manifest.version);
    return 0;
  }
  if (command) {
    try {
      await command.run(args, load);
      return 0;
    } catch (error) {
      console.error(`emerald ${command.name}: ${messageOf(error)}`);
      if (error instanceof UsageError) {
        console.error(`Run 'emerald ${command.name} --help' for its usage.`);
      }
      return error instanceof UsageError ? 2 : 1;
    }
  }
  if (name !== undefined) {
    console.error(`emerald: unknown command "${name}".\n`);
  }
  console.error(usage);
  return 2;
}
