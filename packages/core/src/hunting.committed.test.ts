// The Attribute Menu's hunting lines are prose, so the reader is checked against the
// committed snapshot: a refresh that brings a new tool or rewords a method fails here,
// as does a reworded Critter Safari line.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { huntOf } from './hunting.ts';
import { safariOf } from './safari.ts';
import type { Snapshot } from './snapshot.ts';

const committed = fileURLToPath(new URL('../data/', import.meta.url));
const { shards }: Pick<Snapshot, 'shards'> = JSON.parse(
  await readFile(`${committed}snapshot.json`, 'utf8'),
);
const hunts = shards.flatMap((shard) => shard.huntingLines.map(huntOf));

it('reads every committed hunting line with a set wording as its method', () => {
  expect(hunts.length).toBeGreaterThan(300);
  expect(
    new Set(
      hunts.flatMap((hunt) => (hunt.kind === 'catch' ? [hunt.tool] : [])),
    ),
  ).toEqual(new Set(['Lasso', 'Fishing Net', 'Pocket Black Hole']));
  expect(
    hunts.filter(
      (hunt) =>
        hunt.kind === 'other' &&
        /^(Catch with|Place .*Traps|Charm|Kill .* Salts)/.test(hunt.text),
    ),
  ).toEqual([]);
});

// A reworded Safari line would otherwise fall back to a Hunting line unnoticed.
it('reads every committed line naming the Critter Safari as a Safari way', () => {
  const lines = shards
    .flatMap((shard) => shard.huntingLines)
    .filter((line) => line.includes('Critter Safari'));
  expect(lines.length).toBeGreaterThan(40);
  expect(lines.filter((line) => safariOf(line) === undefined)).toEqual([]);
});

it('reads every committed Charm line down to its bare mobs', () => {
  expect(
    hunts.filter(
      (hunt) => hunt.kind === 'charm' && /Guaranteed|\.$/.test(hunt.mobs),
    ),
  ).toEqual([]);
});
