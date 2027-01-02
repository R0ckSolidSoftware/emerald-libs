import { isDeepStrictEqual } from 'node:util'
import { MetaSchema } from '@r0cksolid/emerald-core'
import { ItemsDataSchema, LoreDataSchema, loreDetails } from '@r0cksolid/emerald-core/items'
import type { ItemsData, LoreData } from '@r0cksolid/emerald-core/items'
import { GreenhouseDataSchema } from '@r0cksolid/emerald-core/greenhouse'
import type { GreenhouseData, Plant } from '@r0cksolid/emerald-core/greenhouse'
import { LevelsDataSchema } from '@r0cksolid/emerald-core/levels'
import type { LevelsData } from '@r0cksolid/emerald-core/levels'
import { LootDataSchema } from '@r0cksolid/emerald-core/loot'
import { MobsDataSchema } from '@r0cksolid/emerald-core/mobs'
import type { MobsData } from '@r0cksolid/emerald-core/mobs'
import { NpcsDataSchema } from '@r0cksolid/emerald-core/npcs'
import type { NpcsData } from '@r0cksolid/emerald-core/npcs'
import { PetsDataSchema } from '@r0cksolid/emerald-core/pets'
import type { PetsData } from '@r0cksolid/emerald-core/pets'
import { RecipesDataSchema } from '@r0cksolid/emerald-core/recipes'
import { ShardsDataSchema } from '@r0cksolid/emerald-core/shards'
import type { ShardsData } from '@r0cksolid/emerald-core/shards'
import { IconsDataSchema, codePointLabel } from '@r0cksolid/emerald-icons'
import type { GlyphTable } from '@r0cksolid/emerald-icons'
import { checked } from './shared/checked.ts'
import type { ImportData } from './data-files.ts'
import { dataCounts } from './import.ts'
import { canonicalJson } from './icons/manifest.ts'
import { unusableUpgrades } from './sources/neu/pets.ts'
import { LEADING_SYMBOL } from './sources/neu/stat-table.ts'

/**
 * Checks the data files' content against their schemas and against each other. The core
 * trusts its records, so this is what an import must pass before it writes them, and what
 * the committed files must still pass. In order: each file's schema; the items'
 * rules, as {@link checkItems} checks them; that the lore is the items'; the stat table's glyphs and
 * names, as {@link checkStatGlyphs} and {@link checkStatNames} check them; the Greenhouse's
 * rules, as {@link checkGreenhouse} checks them; the levels' rules, as {@link checkLevels} checks
 * them; the shards' rules, as {@link checkShards} checks them; the NPCs' rule, as
 * {@link checkNpcs} checks it; the pets' rules, as {@link checkPets} checks them; the mobs'
 * rules, as {@link checkMobs} checks them; then the meta's counts against {@link dataCounts}.
 *
 * @param data - Each file's content, whose types are only claims until this has passed.
 * @throws Error naming the first check that fails; a misfit of a schema names the file's
 * records and the first thing that does not fit.
 */
export function checkData(data: ImportData): void {
  checked(MetaSchema, data.meta, 'Meta')
  checked(ItemsDataSchema, data.items, 'Items data')
  checked(LoreDataSchema, data.lore, 'Lore data')
  checked(GreenhouseDataSchema, data.greenhouse, 'Greenhouse data')
  checked(LevelsDataSchema, data.levels, 'Levels data')
  checked(LootDataSchema, data.loot, 'Loot data')
  checked(ShardsDataSchema, data.shards, 'Shards data')
  checked(NpcsDataSchema, data.npcs, 'NPC data')
  checked(PetsDataSchema, data.pets, 'Pets data')
  checked(RecipesDataSchema, data.recipes, 'Recipes data')
  checked(MobsDataSchema, data.mobs, 'Mobs data')
  checked(IconsDataSchema, data.icons, 'Icons data')
  checkItems(data.items)
  checkLore(data.lore, data.items)
  checkStatGlyphs(data.lore.stats, data.icons.glyphs)
  checkStatNames(data.lore)
  checkGreenhouse(data.greenhouse)
  checkLevels(data.levels)
  checkShards(data.shards)
  checkNpcs(data.npcs)
  checkPets(data.pets, data.lore, data.items)
  checkMobs(data.mobs)
  const [recorded, counted] = [data.meta.counts, dataCounts(data)].map(canonicalJson)
  if (recorded !== counted) {
    throw new Error(`The meta's counts ${recorded} disagree with the records' ${counted}.`)
  }
}

/**
 * Checks that every stat glyph is in the glyph table, so a page can draw it as the game does.
 *
 * @throws Error naming the first stat whose glyph the glyph table lacks, and the glyph's code
 * point.
 */
export function checkStatGlyphs(stats: LoreData['stats'], glyphs: GlyphTable): void {
  for (const [name, { glyph }] of Object.entries(stats)) {
    if (glyph !== undefined && !Object.hasOwn(glyphs, glyph)) {
      throw new Error(`The stat ${name} has glyph ${codePointLabel(glyph)}, which the glyph table lacks.`)
    }
  }
}

/**
 * Checks that the stat table is keyed by bare names, as core reads them back: no key
 * keeps a lore symbol before its name, and every label {@link loreDetails} reads as a
 * stat from any item is a key. The importer strips a label's symbol by its own rule and
 * core by another (`styledStat`), so this is where a disagreement between them shows.
 *
 * @throws Error naming the first key or label that breaks either rule.
 */
function checkStatNames({ lore, stats }: LoreData): void {
  const symbolled = Object.keys(stats).find((name) => LEADING_SYMBOL.test(name))
  if (symbolled !== undefined) {
    throw new Error(`The stat ${symbolled} keeps its lore symbol in its name.`)
  }
  const missing = lore
    .flatMap((record) => {
      const details = loreDetails(record, stats)
      return [...details.stats, ...details.blocks.flatMap((block) => (block.kind === 'stats' ? block.stats : []))]
    })
    .find(({ label }) => !Object.hasOwn(stats, label))
  if (missing) {
    throw new Error(`The lore reads a stat ${missing.label}, which the stat table lacks.`)
  }
}

/** Throws an error naming the first id that more than one record has. */
function checkUnique(kind: string, ids: ReadonlyArray<string>): void {
  const seen = new Set<string>()
  for (const id of ids) {
    if (seen.has(id)) {
      throw new Error(`The ${kind} ${id} has more than one record.`)
    }
    seen.add(id)
  }
}

/**
 * Checks that no two items share an id, that no two collections count one item, and that the
 * members of a family share their category, since a search's category filter keeps or drops a
 * family whole.
 *
 * @throws Error naming the first item, or the family and the two categories, that breaks a rule.
 */
export function checkItems({ items, collections }: Pick<ItemsData, 'items' | 'collections'>): void {
  checkUnique(
    'item',
    items.map(({ id }) => id),
  )
  checkUnique(
    'collection',
    collections.map(({ item }) => item),
  )
  const categories = new Map<string, string>()
  for (const { family, category } of items) {
    if (!family) {
      continue
    }
    const shared = categories.get(family.key) ?? category
    if (shared !== category) {
      throw new Error(
        `Family ${family.key} mixes the ${shared} and ${category} categories, so a category filter would split it.`,
      )
    }
    categories.set(family.key, category)
  }
}

/**
 * Checks that the lore has one record per item, in the items' order.
 *
 * @throws Error naming the first item whose lore is missing or elsewhere, or the first lore of no item.
 */
export function checkLore({ lore }: Pick<LoreData, 'lore'>, { items }: Pick<ItemsData, 'items'>): void {
  const misplaced = [...items, ...lore.slice(items.length)].find((_, index) => lore[index]?.id !== items[index]?.id)
  if (misplaced) {
    throw new Error(`The lore does not have one record per item, in the items' order, from ${misplaced.id} on.`)
  }
}

/** A plant as an error message names it. */
const plantName = (plant: Plant) => (plant.kind === 'fire' ? 'Fire' : plant.id)

/** A plant's identity, which no item id can share with Fire. */
const plantKey = (plant: Plant) => (plant.kind === 'fire' ? 'fire' : `item:${plant.id}`)

/**
 * Checks that no two mutations share an id, and that every requirement names a plant with a
 * mutation or plant record, and a different one from the mutation's other requirements.
 *
 * @throws Error naming the first mutation that breaks a rule, and the plant it requires.
 */
export function checkGreenhouse({ mutations, plants }: Pick<GreenhouseData, 'mutations' | 'plants'>): void {
  checkUnique(
    'mutation',
    mutations.map(({ id }) => id),
  )
  const recorded = new Set([
    ...plants.map(({ plant }) => plantKey(plant)),
    ...mutations.map(({ id }) => plantKey({ kind: 'item', id })),
  ])
  for (const mutation of mutations) {
    if (!('requirements' in mutation)) {
      continue
    }
    const required = new Set<string>()
    for (const { plant } of mutation.requirements) {
      const key = plantKey(plant)
      if (!recorded.has(key)) {
        throw new Error(
          `The mutation ${mutation.id} requires ${plantName(plant)}, which has no plant or mutation record.`,
        )
      }
      if (required.has(key)) {
        throw new Error(`The mutation ${mutation.id} requires ${plantName(plant)} twice.`)
      }
      required.add(key)
    }
  }
}

/** Whether level totals rise from at least 1, as the level lookups need them to. */
const levelsRise = (levels: ReadonlyArray<number>): boolean =>
  levels.length > 0 && levels.every((total, index) => total > (levels[index - 1] ?? 0))

/**
 * Checks that each slayer has one record, with at least one level, level totals that rise, and
 * at least one tier, numbered from 1 in order; that the Catacombs curve's totals rise; and that
 * no Catacombs floor has two base XPs for one mode.
 *
 * @throws Error naming the first slayer, curve or floor that breaks a rule, and its totals or
 * tiers.
 */
export function checkLevels({
  slayers,
  catacombs,
  floorXp,
}: Pick<LevelsData, 'slayers' | 'catacombs' | 'floorXp'>): void {
  checkUnique(
    'slayer',
    slayers.map(({ id }) => id),
  )
  for (const { id, levels, tiers } of slayers) {
    if (!levelsRise(levels)) {
      throw new Error(`The ${id} slayer's level totals must rise from at least 1, not: ${levels.join(', ')}.`)
    }
    if (tiers.length === 0 || !tiers.every(({ tier }, index) => tier === index + 1)) {
      throw new Error(
        `The ${id} slayer's tiers must be numbered from 1 in order, not: ${tiers.map(({ tier }) => tier).join(', ')}.`,
      )
    }
  }
  if (!levelsRise(catacombs.levels)) {
    throw new Error(
      `The Catacombs curve's level totals must rise from at least 1, not: ${catacombs.levels.join(', ')}.`,
    )
  }
  checkUnique(
    'Catacombs floor',
    floorXp.map(({ floor, masterMode }) => `${masterMode ? 'M' : 'F'}${floor}`),
  )
}

/**
 * Checks that no two shards share an id, or both their rarity and number. The fusion engine
 * finds shards by either, so it would lose one of the two.
 *
 * @throws Error naming the first id, or rarity and number, that more than one record has.
 */
export function checkShards({ shards }: Pick<ShardsData, 'shards'>): void {
  checkUnique(
    'shard',
    shards.map(({ id }) => id),
  )
  checkUnique(
    'shard',
    shards.map(({ rarity, number }) => `${rarity} ${number}`),
  )
}

/**
 * Checks that no NPC has two places.
 *
 * @throws Error naming the first NPC that more than one place has.
 */
export function checkNpcs({ places }: Pick<NpcsData, 'places'>): void {
  checkUnique(
    'NPC',
    places.map(({ id }) => id),
  )
}

/**
 * Checks that no two pets share an id, that the items, the lore and the pets agree on which items
 * are pets, that each pet's lore is its item's, and that a Kat chain can follow every upgrade, as
 * {@link unusableUpgrades} says.
 *
 * @throws Error naming the first pet, or the pet of the first upgrade, that breaks a rule.
 */
export function checkPets(
  { pets, upgrades }: Pick<PetsData, 'pets' | 'upgrades'>,
  { lore }: Pick<LoreData, 'lore'>,
  { items }: Pick<ItemsData, 'items'>,
): void {
  checkUnique(
    'pet',
    pets.map(({ id }) => id),
  )
  const petsByFile = [
    new Set(items.flatMap(({ id, category }) => (category === 'pet' ? [id] : []))),
    new Set(lore.flatMap(({ id, pet }) => (pet ? [id] : []))),
    new Set(pets.map(({ id }) => id)),
  ]
  const disputed = petsByFile.flatMap((ids) => [...ids]).find((id) => !petsByFile.every((ids) => ids.has(id)))
  if (disputed !== undefined) {
    throw new Error(`${disputed} is a pet in some of the items, the lore and the pets, but not in all.`)
  }
  const loreOf = new Map(lore.map(({ id, lines }) => [id, lines]))
  const reworded = pets.find((pet) => !isDeepStrictEqual(pet.lore, loreOf.get(pet.id)))
  if (reworded) {
    throw new Error(`The pet ${reworded.id} has other lore than its item.`)
  }
  const [unusable] = unusableUpgrades(upgrades, pets, items).values()
  if (unusable !== undefined) {
    throw new Error(unusable)
  }
}

/**
 * Checks that no two mob variants share an id, and that each drop names one that has a record.
 *
 * @throws Error naming the first variant that breaks a rule, and the item of its drop.
 */
export function checkMobs({ variants, drops }: Pick<MobsData, 'variants' | 'drops'>): void {
  checkUnique(
    'mob variant',
    variants.map(({ id }) => id),
  )
  const recorded = new Set(variants.map(({ id }) => id))
  const lost = drops.find(({ mob }) => !recorded.has(mob))
  if (lost) {
    throw new Error(`A drop of ${lost.item} names the mob variant ${lost.mob}, which has no record.`)
  }
}
