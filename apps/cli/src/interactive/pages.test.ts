import { describe, expect, it } from 'vitest';
import { catalog, SHARD } from './fixture.test-helper.ts';
import { mobOf, noWayOf, npcOf } from './pages.ts';

describe('mobOf', () => {
  it("reads the mob's lore into where it lives, its types and health", () => {
    expect(mobOf(catalog, 'ZEALOT_MONSTER')).toMatchObject({
      about: 'Found exclusively in the Dragon’s Nest.',
      types: 'Ender',
      health: ['13,000'],
    });
    // A slayer boss words its health the other way round.
    expect(mobOf(catalog, 'REVENANT_HORROR_5_BOSS')).toMatchObject({
      about: 'Excruciating',
      health: ['10,000,000'],
    });
  });

  it('makes each drop table a variant, its drops best first and each once, its shards hunted only by their methods', () => {
    const [plain, special] = mobOf(catalog, 'ZEALOT_MONSTER').variants;

    expect(plain).toMatchObject({
      label: 'Zealot',
      level: 55,
      needs: ['Combat Level 12'],
      hunts: [
        { item: SHARD, hunt: { kind: 'catch', tool: 'Pocket Black Hole' } },
        { item: SHARD, hunt: { kind: 'salts', mobs: 'Zealot' } },
      ],
    });
    // Odds per kill come first, then a count that can be zero.
    expect(plain?.drops.map((each) => each.item)).toEqual([
      'EMERALD',
      'REFINED_DIAMOND',
      'DIAMONITE',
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
