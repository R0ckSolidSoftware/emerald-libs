import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { itemWays } from '@r0cksolid/emerald-core';
import type { Snapshot, Way } from '@r0cksolid/emerald-core';
import {
  committedDataDirectory,
  loadItemCatalog,
} from '@r0cksolid/emerald-core/loader';
import { expect, it } from 'vitest';
import { formatWays, NO_WAY, waySections } from './format-ways.ts';
import { namerOf } from './namer.ts';

const catalog = await loadItemCatalog(committedDataDirectory(), null);
const { items, shards }: Snapshot = JSON.parse(
  await readFile(join(committedDataDirectory(), 'snapshot.json'), 'utf8'),
);
const plain = (text: string) => text;

/** The mob a way's line leads with, if it does. */
const mobOf = (way: Way) =>
  way.evidence === 'drop' || way.evidence === 'hunt'
    ? way.record.mob
    : undefined;

it("gives each way's line the things it names, in order, a mob with its drop table", () => {
  const evidence = new Set<string>();
  const wrong: string[] = [];
  for (const { id } of items) {
    for (const way of itemWays(catalog, id)) {
      // Names an item or seller as its id in guillemets, so a line shows which it names.
      const sections = waySections(
        [way],
        { dim: plain, tag: plain },
        {
          nameOf: (each) => each,
          named: (each) => `«${each}»`,
          seller: (each) => `«${each.id}»`,
        },
      );
      for (const { text, targets } of sections.flatMap(({ lines }) => lines)) {
        const mob = mobOf(way);
        const named = mob
          ? [`${mob.itemId} ${mob.id}`]
          : [...text.matchAll(/«([^»]+)»/g)].map(([, each]) => each);
        const given = targets.map((each) =>
          [each.id, each.table].filter(Boolean).join(' '),
        );
        if (given.join() !== named.join()) {
          wrong.push(`${id}: ${text} leads to ${given.join()}`);
        }
        if (targets.length > 0) {
          evidence.add(way.evidence);
        }
      }
    }
  }
  expect(wrong).toEqual([]);
  expect([...evidence].sort()).toEqual([
    'chest',
    'drop',
    'fusion',
    'hunt',
    'recipe',
    'skillAction',
  ]);
});

it('gives the menu lines of a Special recipe every shard they name, in order', () => {
  const names = namerOf(catalog, { name: plain, aside: plain });
  const linesOf = (id: string) => {
    const shard = catalog.shardOf(id)?.shard;
    return waySections(
      itemWays(catalog, id).filter(({ evidence }) => evidence === 'fusion'),
      { dim: plain, tag: () => '' },
      names,
      { special: shard?.recipe, whoIs: () => undefined },
    )
      .flatMap(({ lines }) => lines)
      .filter(({ text }) => text.startsWith('Fusing '));
  };
  const missed = shards.filter(({ id, recipe }) => {
    const wanted = (recipe?.inputs ?? []).flatMap(({ tokens }) =>
      tokens.flatMap((token) => (token.kind === 'shard' ? [token.id] : [])),
    );
    const given = linesOf(id).flatMap(({ targets }) =>
      targets.map((target) => target.id),
    );
    // A shard can fuse with itself, and lines can share one.
    const once = (ids: readonly string[]) => [...new Set(ids)].sort().join();
    return once(wanted) !== once(given);
  });
  expect(missed.map(({ id }) => id)).toEqual([]);

  // The one shard with two lines, where one name also ends another.
  const twoLines = shards.filter(({ fusingLines }) => fusingLines.length > 1);
  expect(
    twoLines.flatMap(({ id }) =>
      linesOf(id).map(({ targets }) =>
        targets.map((target) => names.nameOf(target.id)),
      ),
    ),
  ).toEqual([
    ['Eel Shard', 'Moray Eel Shard'],
    ['Moray Eel Shard', 'Firefox Shard', 'Firefly Shard'],
  ]);
});

it("says a book's Enchantment Table row is for gear, and that nothing gives a book without other ways", () => {
  const textOf = (id: string) => formatWays(id, itemWays(catalog, id), catalog);
  const row = 'Enchantment Table · on gear, not as a book';
  expect(textOf('SHARPNESS;5')).toContain(row);
  expect(textOf('SHARPNESS;5')).not.toContain(NO_WAY);
  expect(textOf('AIMING;5')).toContain(row);
  expect(textOf('AIMING;5')).toContain(NO_WAY);
});
