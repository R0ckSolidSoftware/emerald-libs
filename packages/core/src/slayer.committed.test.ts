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

it("names an item for every slayer's cost", () => {
  const ids = catalog.slayers.flatMap(({ tiers }) =>
    tiers.flatMap(({ cost }) => (cost.kind === 'item' ? [cost.id] : [])),
  );
  expect(ids).toContain('SKYBLOCK_MOTE');
  expect(ids.filter((id) => !catalog.item(id))).toEqual([]);
});
