import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { itemPlan } from '@r0cksolid/emerald-core'
import type { Snapshot } from '@r0cksolid/emerald-core'
import { committedDataDirectory, loadItemCatalog } from '@r0cksolid/emerald-core/loader'
import { expect, it } from 'vitest'
import { number } from '../format-ways.ts'
import { questOf, remaining } from './quest.ts'

const catalog = await loadItemCatalog(committedDataDirectory(), null)
const { recipes }: Snapshot = JSON.parse(await readFile(join(committedDataDirectory(), 'snapshot.json'), 'utf8'))

/**
 * The output of every committed recipe, Kat upgrade and NPC offer, and every shard, each once. Recipes
 * make few shards, since no recipe records a fusion, so the shards bring the fusion steps.
 */
const targets = [
  ...new Set([
    ...[...recipes, ...catalog.npcs.all().flatMap(({ offers }) => offers)].map((recipe) => recipe.output),
    ...catalog.pets.all().flatMap(({ id }) => catalog.recipesFor(id).map(({ output }) => output)),
    ...catalog.shards.all().map((shard) => shard.id),
  ]),
]

// Re-deriving every row from the steps' runs must land on the plan's own counts, which
// covers recipes that make more than one a run and fusions that make two.
it('leaves the whole plan of every committed recipe output and shard with nothing in hand', () => {
  const wrong = targets.filter((id) => {
    const plan = itemPlan(catalog, id, 1)
    const quest = questOf(catalog, id, 1)
    const left = remaining(quest, new Map())
    return (
      quest.rows.some(({ item, count }) => left.rest.get(item) !== count) ||
      // As printed, since the two add their fractions up in another order.
      number(left.coins) !== number(plan.totals.coins) ||
      left.seconds !== plan.totals.durationSeconds ||
      left.steps !== plan.steps.length
    )
  })
  expect(wrong).toEqual([])
})

// Owning Beacon III leaves only the upgrade to Beacon V: Beacon IV and V, their Plasma and
// Refined Mithril, and the Enchanted Mithril and Mithril that make it.
it('leaves only the upgrade from an item the player already has', () => {
  const quest = questOf(catalog, 'BEACON_5', 1)
  const left = remaining(quest, new Map([['BEACON_3', 1]]))
  expect(Object.fromEntries([...left.rest].filter(([, count]) => count > 0))).toEqual({
    MITHRIL_ORE: 1_536_000,
    PLASMA: 6,
    ENCHANTED_MITHRIL: 9600,
    REFINED_MITHRIL: 60,
    BEACON_4: 1,
    BEACON_5: 1,
  })
})

// Good Karma can only be fused, from Decent Karma, which can only be fused too.
it('lists a fused shard after the hunted shards it is fused from', () => {
  const quest = questOf(catalog, 'ATTRIBUTE_SHARD_GOOD_KARMA;1', 1)
  expect(
    quest.rows.map((row) =>
      row.kind === 'step'
        ? `${row.item} by ${row.step.way.method}`
        : `${row.item} hunted: ${row.kind === 'material' && row.ways.some((way) => way.method === 'hunting')}`,
    ),
  ).toEqual([
    'ATTRIBUTE_SHARD_UNITY_IS_STRENGTH;1 hunted: true',
    'ATTRIBUTE_SHARD_BUCKET_LOVER;1 hunted: true',
    'ATTRIBUTE_SHARD_DECENT_KARMA;1 by shardFusion',
    'ATTRIBUTE_SHARD_GOOD_KARMA;1 by shardFusion',
  ])
})
