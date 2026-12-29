import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { itemWays } from '@r0cksolid/emerald-core';
import type { Snapshot, Way } from '@r0cksolid/emerald-core';
import {
  committedDataDirectory,
  loadItemCatalog,
} from '@r0cksolid/emerald-core/loader';
import { expect, it } from 'vitest';
import { waySections } from './format-ways.ts';

const catalog = await loadItemCatalog(committedDataDirectory(), null);
const { items }: Snapshot = JSON.parse(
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
        { named: (each) => `«${each}»`, seller: (each) => `«${each.id}»` },
      );
      for (const { text, targets } of sections.flatMap(({ lines }) => lines)) {
        const mob = mobOf(way);
        const named = mob
          ? [`${mob.itemId} ${mob.id}`]
          : [...text.matchAll(/«([^»]+)»/g)].map(([, each]) => each);
        const given = targets.map((each) =>
          [each.id, each.table].filter(Boolean).join(' '),
        );
        if ([...new Set(given)].join() !== [...new Set(named)].join()) {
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
    'drop',
    'fusion',
    'hunt',
    'recipe',
    'skillAction',
  ]);
});
