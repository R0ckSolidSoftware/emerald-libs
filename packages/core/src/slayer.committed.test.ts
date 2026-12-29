// NEU's slayer constants are hand-maintained, so a refresh that changes what a goal takes,
// or drops the Mote item the Rift's costs name, fails here for a person to check.
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { loadItemCatalog } from './loader.ts';
import { slayerGoal } from './slayer.ts';

const catalog = await loadItemCatalog(
  fileURLToPath(new URL('../data/', import.meta.url)),
  null,
);

it('takes 200 Tier 4 Revenant Horrors and 10,000,000 coins to reach Zombie Slayer 7', () => {
  const goal = slayerGoal(catalog, 'zombie', { xp: 0, level: 7 });
  expect(goal.tiers[3]).toEqual({
    tier: 4,
    xp: 500,
    bosses: 200,
    cost: { kind: 'coins', amount: 10_000_000 },
  });
});

it('takes 3 Tier 4 Inferno Demonlords, at 150,000 coins each, to reach Blaze Slayer 4', () => {
  const goal = slayerGoal(catalog, 'blaze', { xp: 0, level: 4 });
  expect(goal.tiers[3]?.cost).toEqual({ kind: 'coins', amount: 450_000 });
});

it('takes 67 Tier 5 Sven Packmasters, at 1,500 XP and 100,000 coins each, to reach Wolf Slayer 7', () => {
  const goal = slayerGoal(catalog, 'wolf', { xp: 0, level: 7 });
  expect(goal.tiers[4]).toEqual({
    tier: 5,
    xp: 1500,
    bosses: 67,
    cost: { kind: 'coins', amount: 6_700_000 },
  });
});

// The Rift's boss has its own XP list in NEU; without it, the import would fall back to
// the shared list, ten times higher at Tier 5.
it('takes 16 Tier 5 Riftstalker Bloodfiends, at 150 XP and 10,000 Motes each, to reach Vampire Slayer 5', () => {
  const goal = slayerGoal(catalog, 'vampire', { xp: 0, level: 5 });
  expect(goal.tiers[4]).toEqual({
    tier: 5,
    xp: 150,
    bosses: 16,
    cost: { kind: 'item', id: 'SKYBLOCK_MOTE', count: 160_000 },
  });
});

it("names an item for every slayer's cost", () => {
  const ids = catalog.slayers.flatMap(({ tiers }) =>
    tiers.flatMap(({ cost }) => (cost.kind === 'item' ? [cost.id] : [])),
  );
  expect(ids).toContain('SKYBLOCK_MOTE');
  expect(ids.filter((id) => !catalog.item(id))).toEqual([]);
});
