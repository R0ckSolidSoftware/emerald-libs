import { greenhouseLayout } from '@r0cksolid/emerald-core';
import { defineCommand } from './command.ts';
import { formatGreenhouse } from './format-greenhouse.ts';

/**
 * `emerald greenhouse <mutation-id>`: prints how to spawn a Greenhouse mutation, as text
 * or, with `--json`, exactly as the layout query answers it.
 */
export const greenhouse = defineCommand({
  name: 'greenhouse',
  summary: 'Print the layout that spawns a Greenhouse mutation.',
  argument: { name: 'mutation-id' },
  options: {
    json: {
      type: 'boolean',
      description: "Print the layout query's answer as JSON.",
    },
  },
  async run({ values, argument, catalog, item }) {
    const found = item(argument);
    const answer = greenhouseLayout(catalog, found.id);
    console.log(
      values.json
        ? JSON.stringify(answer, null, 2)
        : formatGreenhouse(found, answer, (id) => item(id).displayName),
    );
  },
});
