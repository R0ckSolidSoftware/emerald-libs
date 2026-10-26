import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { itemWays } from '@grind/core';
import { COMMITTED_DATA_DIRECTORY, loadItemCatalog } from '@grind/core/loader';
import { formatWays } from './format-ways.ts';
import type { Command } from './command.ts';

const USAGE = 'Usage: grind ways <item-id> [--json] [--snapshot <dir>]';

/**
 * `grind ways <item-id>`: prints every way to get the item, as text or, with `--json`,
 * as the ways query answers it. `--snapshot` loads another snapshot directory than the
 * committed one, such as a fresh import before it is committed.
 */
export const ways: Command = {
  summary: 'Print every way to get an item.',
  async run(args) {
    let options;
    try {
      options = parseArgs({
        args: [...args],
        options: {
          json: { type: 'boolean', default: false },
          snapshot: { type: 'string', default: COMMITTED_DATA_DIRECTORY },
        },
        allowPositionals: true,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`grind ways: ${message}\n${USAGE}`);
      return 2;
    }
    const { values, positionals } = options;
    const [id, ...extra] = positionals;
    if (id === undefined || extra.length > 0) {
      console.error(USAGE);
      return 2;
    }

    // `pnpm grind` runs from the repository root; INIT_CWD is where it was typed.
    const directory = resolve(
      process.env['INIT_CWD'] ?? process.cwd(),
      values.snapshot,
    );
    const catalog = await loadItemCatalog(directory, null);
    const item = catalog.item(id);
    if (!item) {
      console.error(`grind ways: no item has the id "${id}".`);
      return 1;
    }
    const answer = itemWays(catalog, id);
    console.log(
      values.json ? JSON.stringify(answer, null, 2) : formatWays(item, answer),
    );
    return 0;
  },
};
