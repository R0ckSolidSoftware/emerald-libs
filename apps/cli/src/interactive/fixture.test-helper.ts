// The fixture data, extended in memory with a mob that has variants and a shard to hunt,
// a slayer boss's lore, a mob whose lore names its one type, and an NPC's own item, which
// the fixture lacks.
import { CRAFT_SLOTS, createItemCatalog } from '@r0cksolid/emerald-core'
import type { CatalogData, ItemCatalog, LevelStyle } from '@r0cksolid/emerald-core'
import type { ItemRecord } from '@r0cksolid/emerald-core/items'
import type { MobVariantRecord, StoredDropSource } from '@r0cksolid/emerald-core/mobs'
import { fixtureData } from './data.test-helper.ts'
import type { Row } from './quest.ts'
import { initialState, reduce } from './state.ts'
import type { Action, State } from './state.ts'

const data = fixtureData()
const { recipes, mobs } = data

/** A shard of the fixture's, which Zealot's hunts catch. */
export const SHARD = 'ATTRIBUTE_SHARD_FORTUNATE_FARMER;1'

type AddedItem = Omit<ItemRecord, 'rarity'> & { readonly lore: ReadonlyArray<string> }

/** The fixture's items and their lore, with some added. */
const withItems = (added: ReadonlyArray<AddedItem>): Pick<CatalogData, 'items' | 'lore'> => ({
  items: {
    ...data.items,
    items: [...data.items.items, ...added.map(({ lore: _, ...record }) => ({ ...record, rarity: 'UNKNOWN' as const }))],
  },
  lore: {
    ...data.lore,
    lore: [...data.lore.lore, ...added.map(({ id, lore }) => ({ id, lines: lore, wikiLinks: [] }))],
  },
})

const zealot = (table: number, displayName: string): MobVariantRecord => ({
  id: `ZEALOT_MONSTER__${table}`,
  itemId: 'ZEALOT_MONSTER',
  displayName,
  level: 55,
  requirements: ['Requirements:', ' - Combat Level 12'],
})

const drop = (table: number, dropped: string, percent: number, notes: Array<string> = []): StoredDropSource => ({
  item: dropped,
  mob: `ZEALOT_MONSTER__${table}`,
  minCount: 1,
  maxCount: 1,
  chance: { kind: 'parsed', percent },
  notes,
})

/** The fixture's records, plus a complete craft of each key from one each of its ids. Ids the fixture lacks get a stub item. */
export const catalogOfCrafts = (crafts: ReadonlyMap<string, ReadonlyArray<string>>) => {
  const known = new Set(data.items.items.map(({ id }) => id))
  const ids = new Set([...crafts.keys(), ...[...crafts.values()].flat()].filter((id) => !known.has(id)))
  return createItemCatalog({
    ...data,
    ...withItems([...ids].map((id) => ({ id, displayName: id, category: 'item', lore: [] }))),
    recipes: {
      ...recipes,
      recipes: [
        ...recipes.recipes,
        ...[...crafts].map(([output, inputs]) => ({
          kind: 'craft' as const,
          id: `${output}:craft:0`,
          output,
          outputCount: 1,
          completeness: { status: 'complete' as const },
          costs: CRAFT_SLOTS.flatMap((slot, index) => {
            const id = inputs[index]
            return id ? [{ kind: 'item' as const, id, count: 1, slot }] : []
          }),
        })),
      ],
    },
  })
}

/**
 * The fixture catalog, with Zealot (two variants), Zombie and the Mine Merchant as
 * items, writing levels in `levels`.
 */
export const catalogIn = (levels?: LevelStyle) =>
  createItemCatalog(
    {
      ...data,
      ...withItems([
        {
          id: 'ZEALOT_MONSTER',
          displayName: 'Zealot (Monster)',
          shownName: 'Zealot',
          category: 'mob',
          mobKind: 'Monster',
          mobTypes: ['Ender'],
          lore: ['Found exclusively in the Dragon’s Nest.', 'Mob Types: Ender', 'MONSTER'],
        },
        {
          id: 'ZOMBIE_MONSTER',
          displayName: 'Zombie (Monster)',
          shownName: 'Zombie',
          category: 'mob',
          mobKind: 'Monster',
          mobTypes: ['Undead'],
          // The game draws a glyph before the type.
          lore: ['Mob Type: \uE084 Undead', '', 'Brains.', '', 'Found on Private Islands.'],
        },
        {
          id: 'MINE_MERCHANT_NPC',
          displayName: 'Mine Merchant (NPC)',
          shownName: 'Mine Merchant',
          category: 'npc',
          lore: ['Sells gems.'],
        },
      ]),
      mobs: {
        ...mobs,
        variants: [...mobs.variants, zealot(0, 'Zealot'), zealot(1, 'Zealot (Special)')],
        drops: [
          ...mobs.drops,
          drop(0, 'REFINED_DIAMOND', 2),
          drop(0, 'EMERALD', 100),
          // NEU lists one drop twice.
          drop(0, 'EMERALD', 100),
          // A count that can be zero makes the odds per kill unknown.
          { ...drop(0, 'DIAMONITE', 100), minCount: 0, maxCount: 2 },
          // Beside its methods, a hunted table's notes can word a fusion or another way in.
          drop(0, SHARD, 100, [
            'Catch with Pocket Black Hole.',
            'Kill Zealot while using Salts.',
            'Fusing Zealot Shard with Ender Category.',
            'Obtained from Pandas on Galatea.',
          ]),
          drop(1, 'EMERALD', 100),
        ],
      },
    },
    { levels },
  )

/** The fixture catalog in the default level style. */
export const catalog = catalogIn()

/**
 * The quest for the first search row of `query`, with the ways of its first row that `is`
 * matches open.
 *
 * @throws When the search opens no quest, or no row matches.
 */
export function waysOf(catalog: ItemCatalog, query: string, is: (row: Row) => boolean): State {
  const play = (from: State, actions: Array<Action>) =>
    actions.reduce((state, action) => reduce(catalog, state, action), from)
  const quest = play(initialState(catalog), [{ type: 'type', text: query }, { type: 'open' }])
  if (quest.screen.kind !== 'quest') {
    throw new Error(`"${query}" opened a ${quest.screen.kind}`)
  }
  const by = quest.screen.quest.rows.findIndex(is)
  if (by < 0) {
    throw new Error(`no row of the quest for "${query}" matches`)
  }
  return play(quest, [{ type: 'move', by }, { type: 'open' }])
}
