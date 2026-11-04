// The `grind` command: `grind <command> [arguments]`. Each subcommand is one module listed
// here, and all but `config` are declared with defineCommand. Bare `grind` in a terminal
// opens the interactive mode instead.
import { COMMITTED_DATA_DIRECTORY, loadItemCatalog } from '@grind/core/loader';
import { EXIT_CODES, UsageError, type Command } from './command.ts';
import { config } from './config.ts';
import { plan } from './plan.ts';
import { search } from './search.ts';
import { readSettings } from './settings.ts';
import { ways } from './ways.ts';

const COMMANDS: ReadonlyMap<string, Command> = new Map(
  [search, ways, plan, config].map((command) => [command.name, command]),
);

const usage = [
  'Usage: grind <command> [arguments]',
  '',
  'Run grind with no command in a terminal to browse items interactively.',
  '',
  'Commands:',
  ...[...COMMANDS.values()].map(
    ({ name, summary }) => `  ${name.padEnd(8)}${summary}`,
  ),
  '',
  "Run 'grind <command> --help' for a command's arguments and options.",
  '',
  'Exit codes:',
  ...EXIT_CODES.map((line) => `  ${line}`),
].join('\n');

/** Shows a failure as one line: a stack trace adds only noise for a user. */
const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const [name, ...args] = process.argv.slice(2);
const command = name === undefined ? undefined : COMMANDS.get(name);
if (name === undefined && process.stdin.isTTY && process.stdout.isTTY) {
  try {
    const { levels } = await readSettings();
    const catalog = await loadItemCatalog(COMMITTED_DATA_DIRECTORY, null, {
      levels,
    });
    // Loaded only here, so a subcommand never loads the terminal library.
    const { runInteractive } = await import('./interactive/terminal.ts');
    await runInteractive(catalog);
  } catch (error) {
    console.error(`grind: ${messageOf(error)}`);
    process.exitCode = 1;
  }
} else if (name === '--help' || name === '-h') {
  console.log(usage);
} else if (command) {
  try {
    await command.run(args);
  } catch (error) {
    console.error(`grind ${command.name}: ${messageOf(error)}`);
    if (error instanceof UsageError)
      console.error(`Run 'grind ${command.name} --help' for its usage.`);
    process.exitCode = error instanceof UsageError ? 2 : 1;
  }
} else {
  if (name !== undefined) console.error(`grind: unknown command "${name}".\n`);
  console.error(usage);
  process.exitCode = 2;
}
