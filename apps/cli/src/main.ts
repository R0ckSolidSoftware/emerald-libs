// The `grind` command: `grind <command> [arguments]`. Each subcommand is one module
// declared with defineCommand and listed here.
import { EXIT_CODES, UsageError, type Command } from './command.ts';
import { search } from './search.ts';
import { ways } from './ways.ts';

const COMMANDS: ReadonlyMap<string, Command> = new Map(
  [search, ways].map((command) => [command.name, command]),
);

const usage = [
  'Usage: grind <command> [arguments]',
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

const [name, ...args] = process.argv.slice(2);
const command = name === undefined ? undefined : COMMANDS.get(name);
if (name === '--help' || name === '-h') {
  console.log(usage);
} else if (command) {
  try {
    await command.run(args);
  } catch (error) {
    // One line naming the problem: a stack trace adds only noise for a user.
    const message = error instanceof Error ? error.message : String(error);
    console.error(`grind ${command.name}: ${message}`);
    if (error instanceof UsageError)
      console.error(`Run 'grind ${command.name} --help' for its usage.`);
    process.exitCode = error instanceof UsageError ? 2 : 1;
  }
} else {
  if (name !== undefined) console.error(`grind: unknown command "${name}".\n`);
  console.error(usage);
  process.exitCode = 2;
}
