import { describe, expect, it } from 'vitest';
import { collectionsOf, readCollections } from './collections.ts';
import { sha1Of } from './minecraft/download.ts';

/** A collections resource body, as Hypixel serves it, listing each skill's item ids. */
const body = (
  collections: Record<string, readonly string[]>,
  version = '0.27.2.17',
) =>
  new TextEncoder().encode(
    JSON.stringify({
      success: true,
      lastUpdated: 1_793_130_494_814,
      version,
      collections: Object.fromEntries(
        Object.entries(collections).map(([skill, ids]) => [
          skill,
          {
            name: `${skill[0]}${skill.slice(1).toLowerCase()}`,
            items: Object.fromEntries(ids.map((id) => [id, { name: id }])),
          },
        ]),
      ),
    }),
  );

describe('readCollections', () => {
  it('reads each item under its skill, in skill order then by id, with NEU ids', () => {
    const served = body({
      MINING: ['OBSIDIAN', 'INK_SACK:4', 'GEMSTONE_COLLECTION'],
      FARMING: ['WHEAT', 'MUSHROOM_COLLECTION'],
    });
    const items = new Set(['OBSIDIAN', 'INK_SACK-4', 'WHEAT']);
    expect(readCollections(served, (id) => items.has(id))).toEqual({
      pin: { version: '0.27.2.17', sha1: sha1Of(served) },
      collections: [
        { item: 'WHEAT', skill: 'FARMING' },
        { item: 'INK_SACK-4', skill: 'MINING' },
        { item: 'OBSIDIAN', skill: 'MINING' },
      ],
      skipped: [],
    });
  });

  it('lists a collection item with no item file as skipped', () => {
    expect(
      readCollections(body({ MINING: ['NEW_ORE'] }), () => false).skipped,
    ).toEqual([
      {
        kind: 'collection',
        file: 'collections',
        reason: 'Mining collection item NEW_ORE has no item file.',
      },
    ]);
  });

  it('rejects a body that is not a successful collections resource, or names an unknown skill', () => {
    const fails = (text: string) =>
      expect(() =>
        readCollections(new TextEncoder().encode(text), () => true),
      ).toThrow(/collections resource/);
    fails('{"success":false}');
    fails('{"success":true,"version":"1","collections":{"MINING":{}}}');
    fails('not json');
    expect(() =>
      readCollections(body({ CARPENTRY: ['PLANK'] }), () => true),
    ).toThrow(/CARPENTRY/);
  });
});

describe('collectionsOf', () => {
  it('reuses recorded records and their pin, skipping an item that has lost its file', () => {
    const pin = { version: '0.27.2.17', sha1: 'a'.repeat(40) };
    expect(
      collectionsOf(
        {
          kind: 'recorded',
          pin,
          collections: [
            { item: 'OBSIDIAN', skill: 'MINING' },
            { item: 'GONE', skill: 'MINING' },
          ],
        },
        (id) => id === 'OBSIDIAN',
      ),
    ).toEqual({
      pin,
      collections: [{ item: 'OBSIDIAN', skill: 'MINING' }],
      skipped: [
        {
          kind: 'collection',
          file: 'collections',
          reason: 'Mining collection item GONE has no item file.',
        },
      ],
    });
  });
});
