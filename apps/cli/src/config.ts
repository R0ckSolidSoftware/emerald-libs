import { parseArgs } from 'node:util';
import {
  DEFAULT_LEVEL_STYLE,
  LEVEL_STYLES,
  isLevelStyle,
} from '@r0cksolid/emerald-core';
import { EXIT_CODES, examplesHelp, UsageError } from './command.ts';
import type { Command } from './command.ts';
import { readSettings, saveSettings, settingsPath } from './settings.ts';
import type { Settings } from './settings.ts';

const STYLES = LEVEL_STYLES.join('|');

const EXAMPLES: Command['examples'] = [
  'emerald config levels',
  'emerald config levels number',
];

/** `emerald config --help`, built here because no option or argument is shared with the rest. */
const help = () =>
  [
    `Usage: emerald config levels [${STYLES}]`,
    '',
    ...examplesHelp(EXAMPLES),
    '',
    'Show or save how runes, enchanted books and minions write their level. With a style,',
    'saves it; without one, prints the current style.',
    '',
    `Settings file: ${settingsPath()}`,
    '',
    'Exit codes:',
    ...EXIT_CODES.map((line) => `  ${line}`),
  ].join('\n');

/**
 * `emerald config levels [roman|number]`: shows or saves the level style. It isn't declared
 * with `defineCommand`, because that loads the catalog, which a setting has no use for.
 */
export const config: Command = {
  name: 'config',
  summary: 'Show or save a setting.',
  examples: EXAMPLES,
  async run(args) {
    let parsed;
    try {
      parsed = parseArgs({
        args: [...args],
        options: { help: { type: 'boolean', short: 'h' } },
        allowPositionals: true,
      });
    } catch (error) {
      throw new UsageError(
        error instanceof Error ? error.message : String(error),
      );
    }
    if (parsed.values.help) {
      console.log(help());
      return;
    }
    const [setting, value, extra] = parsed.positionals;
    if (setting === undefined) {
      throw new UsageError('missing <setting>.');
    }
    if (setting !== 'levels') {
      throw new UsageError(`unknown setting "${setting}"; try levels.`);
    }
    if (extra !== undefined) {
      throw new UsageError(`unexpected argument "${extra}".`);
    }

    if (value === undefined) {
      console.log((await readSettings()).levels ?? DEFAULT_LEVEL_STYLE);
      return;
    }
    if (!isLevelStyle(value)) {
      throw new UsageError(
        `levels must be ${LEVEL_STYLES.join(' or ')}, not "${value}".`,
      );
    }
    // Saving replaces a file that can't be read as settings, so this command can repair it.
    const settings = await readSettings().catch((): Settings => ({}));
    await saveSettings({ ...settings, levels: value });
    console.log(value);
  },
};
