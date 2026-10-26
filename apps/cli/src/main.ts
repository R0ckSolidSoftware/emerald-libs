// The `grind` command: `grind <command> [arguments]`. Each subcommand lives in its own
// module and is listed in COMMANDS, so a new one is a new module and one line here.
import type { Command } from './command.ts';
import { ways } from './ways.ts';

const COMMANDS: ReadonlyMap<string, Command> = new Map([['ways', ways]]);

const usage = [
  'Usage: grind <command> [arguments]',
  '',
  'Commands:',
  ...[...COMMANDS].map(
    ([name, { summary }]) => `  ${name.padEnd(8)}${summary}`,
  ),
].join('\n');

const [name, ...args] = process.argv.slice(2);
const command = name === undefined ? undefined : COMMANDS.get(name);
if (command) {
  try {
    process.exitCode = await command.run(args);
  } catch (error) {
    // Such as a snapshot that cannot be read: the message names it, a stack trace adds noise.
    console.error(
      `grind ${name}: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  }
} else {
  if (name !== undefined) console.error(`grind: unknown command "${name}".\n`);
  console.error(usage);
  process.exitCode = 2;
}
