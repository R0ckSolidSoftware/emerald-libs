import { isDeepStrictEqual } from 'node:util'
import { MetaSchema, SnapshotSchema, createItemCatalog, loreDetails } from '@r0cksolid/emerald-core'
import type { Snapshot } from '@r0cksolid/emerald-core'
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
import { checked } from './checked.ts'
import type { ImportData } from './data-files.ts'
import { dataCounts } from './import.ts'
import { canonicalJson } from './manifest.ts'
import { LEADING_SYMBOL } from './stat-table.ts'

/**
 * Checks the data files' content against their schemas and against each other. The core
 * trusts its records, so this is what an import must pass before it writes them, and what
 * the committed files must still pass. In order: each file's schema; the rules
 * {@link createItemCatalog} enforces, such as one record per item; the stat table's glyphs and
 * names, as {@link checkStatGlyphs} and {@link checkStatNames} check them; the Greenhouse's
 * rules, as {@link checkGreenhouse} checks them; the levels' rules, as {@link checkLevels} checks
 * them; the shards' rules, as {@link checkShards} checks them; the NPCs' rule, as
 * {@link checkNpcs} checks it; the pets' rules, as {@link checkPets} checks them; the mobs'
 * rules, as {@link checkMobs} checks them; then the meta's counts against {@link dataCounts}.
 *
 * @param data - Each file's content, whose types are only claims until this has passed.
 * @throws Error naming the first check that fails; a misfit of a schema names the file's
 * records and the first thing that does not fit, and a catalog rule fails with the
 * catalog's own message.
 */
export function checkData(data: ImportData): void {
  checked(SnapshotSchema, data.snapshot, 'Snapshot')
  checked(MetaSchema, data.meta, 'Meta')
  checked(GreenhouseDataSchema, data.greenhouse, 'Greenhouse data')
  checked(LevelsDataSchema, data.levels, 'Levels data')
  checked(LootDataSchema, data.loot, 'Loot data')
  checked(ShardsDataSchema, data.shards, 'Shards data')
  checked(NpcsDataSchema, data.npcs, 'NPC data')
  checked(PetsDataSchema, data.pets, 'Pets data')
  checked(RecipesDataSchema, data.recipes, 'Recipes data')
  checked(MobsDataSchema, data.mobs, 'Mobs data')
  checked(IconsDataSchema, data.icons, 'Icons data')
  createItemCatalog(data)
  checkStatGlyphs(data.snapshot.stats, data.icons.glyphs)
  checkStatNames(data.snapshot)
  checkGreenhouse(data.greenhouse)
  checkLevels(data.levels)
  checkShards(data.shards)
  checkNpcs(data.npcs)
  checkPets(data.pets, data.snapshot.items)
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
export function checkStatGlyphs(stats: Snapshot['stats'], glyphs: GlyphTable): void {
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
function checkStatNames({ items, stats }: Snapshot): void {
  const symbolled = Object.keys(stats).find((name) => LEADING_SYMBOL.test(name))
  if (symbolled !== undefined) {
    throw new Error(`The stat ${symbolled} keeps its lore symbol in its name.`)
  }
  const missing = items
    .flatMap((item) => {
      const details = loreDetails(item, stats)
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
 * Checks that no two pets share an id, that each pet's lore is its item's, that no two Kat
 * upgrades make the same pet, since a Kat chain follows one, and that each costs exactly one pet
 * besides the one it makes, since the chain goes on from it.
 *
 * @throws Error naming the first pet that breaks a rule.
 */
export function checkPets({ pets, upgrades }: Pick<PetsData, 'pets' | 'upgrades'>, items: Snapshot['items']): void {
  checkUnique(
    'pet',
    pets.map(({ id }) => id),
  )
  const loreOf = new Map(items.map(({ id, lore }) => [id, lore]))
  const reworded = pets.find(({ id, lore }) => !isDeepStrictEqual(lore, loreOf.get(id)))
  if (reworded) {
    throw new Error(`The pet ${reworded.id} has other lore than its item.`)
  }
  checkUnique(
    'Kat upgrade to',
    upgrades.map(({ output }) => output),
  )
  const petIds = new Set(pets.map(({ id }) => id))
  const unclear = upgrades.find(
    ({ output, costs }) =>
      costs.filter((cost) => cost.kind === 'item' && cost.id !== output && petIds.has(cost.id)).length !== 1,
  )
  if (unclear) {
    throw new Error(`The Kat upgrade to ${unclear.output} doesn't cost exactly one other pet.`)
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
