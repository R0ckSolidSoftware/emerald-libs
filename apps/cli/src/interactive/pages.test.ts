import { describe, expect, it } from 'vitest';
import { catalog, SHARD } from './fixture.test-helper.ts';
import { huntMethods, mobOf, noWayOf, npcOf } from './pages.ts';

describe('huntMethods', () => {
  it('names each method in note order, joining a note NEU wraps over lines', () => {
    expect(
      huntMethods([
        ' - Place Traps in Murkwater Depths.',
        '(Underwater).',
        ' - Catch with a Fishing Net.',
        ' - Kill Cricket, Fly, or',
        'Mite while using Salts.',
        ' - Charm Fly.',
      ]),
    ).toEqual([
      { method: 'Hunting Trap', note: 'Murkwater Depths (Underwater)' },
      { method: 'Fishing Net', note: '' },
      { method: 'Salts', note: 'kill Cricket, Fly, or Mite' },
      { method: 'Charm', note: '' },
    ]);
    // Notes without a full stop stay apart.
    expect(
      huntMethods([
        ' - Catch with Lasso',
        ' - Kill Dreadwing while using Salts',
      ]),
    ).toEqual([
      { method: 'Lasso', note: '' },
      { method: 'Salts', note: 'kill Dreadwing' },
    ]);
    expect(huntMethods([' - Found in Helix Tree Gifts.'])).toEqual([
      { method: 'Other', note: 'Found in Helix Tree Gifts.' },
    ]);
  });
});

describe('mobOf', () => {
  it("reads the mob's lore into where it lives, its types and health", () => {
    expect(mobOf(catalog, 'ZEALOT_MONSTER')).toMatchObject({
      about: 'Found exclusively in the Dragon’s Nest.',
      types: 'Ender',
      health: ['13,000'],
    });
  });

  it('makes each drop table a variant, its drops best first and each once, its shards hunts', () => {
    const [plain, special] = mobOf(catalog, 'ZEALOT_MONSTER').variants;

    expect(plain).toMatchObject({
      label: 'Zealot',
      level: 55,
      needs: ['Combat Level 12'],
      hunts: [
        { item: SHARD, method: 'Pocket Black Hole', note: '' },
        { item: SHARD, method: 'Salts', note: 'kill Zealot' },
      ],
    });
    expect(plain?.drops.map((each) => each.item)).toEqual([
      'EMERALD',
      'REFINED_DIAMOND',
    ]);
    expect(special).toMatchObject({ label: 'Zealot (Special)', hunts: [] });
  });
});

describe('npcOf and noWayOf', () => {
  it("lists an NPC's offers, and the recipes an item without a way is used in", () => {
    expect(
      npcOf(catalog, 'MINE_MERCHANT_NPC').offers.map((offer) => offer.output),
    ).toEqual(['DIAMONITE', 'ENCHANTED_DIAMOND_BLOCK']);
    expect(
      noWayOf(catalog, 'ENCHANTED_RAW_CHICKEN', 1).uses.map(
        (recipe) => recipe.output,
      ),
    ).toEqual(['TIGER;4']);
  });
});
