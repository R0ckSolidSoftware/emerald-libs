import { z } from 'zod'
import { RARITIES } from '@r0cksolid/emerald-core'
import { familyTags } from './family.ts'
import type { SourceItem } from './items.ts'
import type { ItemRecord } from '@r0cksolid/emerald-core/items'
import type { KatRecipe, PetLevels, PetRecord } from '@r0cksolid/emerald-core/pets'
import { readJson } from './checked.ts'

/** One end of a petnums entry: the numbered values in order, and the named ones. */
const NumsSchema = z.strictObject({
  otherNums: z.array(z.number()),
  statNums: z.record(z.string(), z.number()),
})
type Nums = z.infer<typeof NumsSchema>

/**
 * One pet at one rarity in petnums: its values at level 1 and level 100, and for a pet
 * whose values start later, the levels they span instead, such as `101:200:1`.
 */
const EntrySchema = z.strictObject({
  '1': NumsSchema,
  '100': NumsSchema,
  stats_levelling_curve: z.string().exactOptional(),
})
type Entry = z.infer<typeof EntrySchema>

/** NEU's `constants/petnums.json`: pet, then rarity name, then {@link EntrySchema}. */
const PetNumsSchema = z.record(z.string(), z.record(z.string(), EntrySchema))
export type PetNums = z.infer<typeof PetNumsSchema>

/** Where petnums lives in a NEU checkout. */
const PETNUMS_FILE = 'constants/petnums.json'

/**
 * Reads NEU's per-level pet values from a checkout.
 *
 * @param directory - The NEU checkout.
 * @returns The file's content, checked against its expected shape.
 * @throws Error when the file is missing, is not JSON, or does not fit that shape.
 */
export const readPetNums = (directory: string): Promise<PetNums> => readJson(directory, PETNUMS_FILE, PetNumsSchema)

/**
 * Looks up a key a record holds itself, so a name such as `constructor` never reaches
 * `Object.prototype`.
 *
 * @param record - The record, parsed from JSON.
 * @param key - The key.
 * @returns The value, or `undefined` when the record does not hold the key.
 */
function own<Value>(record: Readonly<Record<string, Value>>, key: string): Value | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined
}

/** A value placeholder in pet text, such as `{DEFENSE}` or `{0}`. */
const PLACEHOLDER = /\{([A-Za-z0-9_]+)\}/g
/** The level placeholder, which names no value; the importer strips it from pet names. */
const LEVEL_PLACEHOLDER = 'LVL'
/**
 * A pet's id: its petnums name, then its rarity's index in {@link RARITIES}, from 0
 * (Common) past 5 (Mythic) to 7 (Special) and 8 (Very Special), as the Phoenix has.
 */
const PET_ID = /^(.+);(\d+)$/
/** A petnums levelling curve the importer reads: the first and last level, then curve type 1. */
const LEVELLING_CURVE = /^(\d+):(\d+):1$/

/**
 * Names the value placeholders in an item's text.
 *
 * @param item - The item; its display name and lore are its text.
 * @returns Each placeholder's name without braces, once, in the order the text first uses it.
 */
function placeholdersOf(item: Pick<SourceItem, 'displayName' | 'lore'>): Array<string> {
  const names = [item.displayName, ...item.lore].flatMap((text) =>
    [...text.matchAll(PLACEHOLDER)].flatMap(([, name]) =>
      name === undefined || name === LEVEL_PLACEHOLDER ? [] : [name],
    ),
  )
  return [...new Set(names)]
}

/**
 * Reads one placeholder's value at both ends from a petnums entry.
 *
 * @param entry - The pet's entry at its rarity.
 * @param name - The placeholder's name: a `statNums` key, or an `otherNums` index.
 * @returns Both ends, or `undefined` when either end lacks the value.
 */
function endsOf(entry: Entry, name: string): PetLevels['values'][string] | undefined {
  const at = ({ otherNums, statNums }: Nums) => (/^\d+$/.test(name) ? otherNums[Number(name)] : own(statNums, name))
  const atMin = at(entry['1'])
  const atMax = at(entry['100'])
  return atMin === undefined || atMax === undefined ? undefined : { atMin, atMax }
}

/**
 * Reads the levels a petnums entry's two ends stand for.
 *
 * @param entry - The pet's entry at its rarity.
 * @param label - Names the pet and rarity in an error.
 * @returns 1 to 100, or the range of its levelling curve.
 * @throws Error when the entry has a curve other than `<first>:<last>:1` with first below last.
 */
function rangeOf(entry: Entry, label: string): Pick<PetLevels, 'min' | 'max'> {
  const curve = entry.stats_levelling_curve
  if (curve === undefined) {
    return { min: 1, max: 100 }
  }
  const [, first, last] = LEVELLING_CURVE.exec(curve) ?? []
  const min = Number(first)
  const max = Number(last)
  if (!(min >= 1 && min < max)) {
    throw new Error(`petnums gives ${label} the levelling curve "${curve}", which the importer does not read.`)
  }
  return { min, max }
}

/**
 * Resolves every pet's value placeholders against petnums.
 *
 * @remarks
 * A pet's petnums name and rarity come from its id: `ARMADILLO;2` is `ARMADILLO` at
 * `RARE`. Only the placeholders an item's text uses are kept. Both checks guard against
 * NEU's items and petnums drifting apart, which would otherwise show raw placeholders or
 * leave values unused.
 *
 * @param items - Every imported item.
 * @param petnums - NEU's per-level pet values; see {@link readPetNums}.
 * @returns Each pet's levels by item id, for every item whose text holds a value placeholder.
 * @throws Error naming the item when it is no pet or one of its placeholders has no value, and
 * naming the pet and rarity when a petnums entry is used by no item or has a curve it cannot read.
 */
function petLevelsOf(
  items: ReadonlyArray<Pick<SourceItem, 'id' | 'displayName' | 'lore' | 'petType'>>,
  petnums: PetNums,
): Map<string, PetLevels> {
  const levels = new Map<string, PetLevels>()
  const used = new Set<string>()
  for (const item of items) {
    const names = placeholdersOf(item)
    const [first] = names
    if (first === undefined) {
      continue
    }
    const [, pet = '', index] = PET_ID.exec(item.id) ?? []
    const rarity = item.petType === undefined || index === undefined ? undefined : RARITIES[Number(index)]
    /** Fails the import over a placeholder of this item that has no value. */
    const unresolved = (name: string) =>
      new Error(
        rarity === undefined
          ? `Item ${item.id} has the placeholder {${name}}, but it is no pet, or its id names no rarity.`
          : `Pet ${item.id} has the placeholder {${name}}, which petnums does not give for ${pet} at ${rarity}.`,
      )
    const entry = rarity === undefined ? undefined : own(own(petnums, pet) ?? {}, rarity)
    if (!entry) {
      throw unresolved(first)
    }
    const values: PetLevels['values'] = {}
    for (const name of names) {
      const ends = endsOf(entry, name)
      if (!ends) {
        throw unresolved(name)
      }
      values[name] = ends
    }
    const label = `${pet} at ${rarity}`
    used.add(label)
    levels.set(item.id, { ...rangeOf(entry, label), values })
  }
  for (const [pet, rarities] of Object.entries(petnums)) {
    for (const rarity of Object.keys(rarities)) {
      if (!used.has(`${pet} at ${rarity}`)) {
        throw new Error(`petnums gives ${pet} at ${rarity}, but no pet item uses it.`)
      }
    }
  }
  return levels
}

/**
 * Builds the record of every item that is a pet: one the importer gave a `petType`.
 *
 * @param items - Every imported item.
 * @param petnums - NEU's per-level pet values; see {@link readPetNums}.
 * @returns One record per pet, in the items' order.
 * @throws Error as {@link petLevelsOf} does.
 */
export function petRecordsOf(items: ReadonlyArray<SourceItem>, petnums: PetNums): Array<PetRecord> {
  const levels = petLevelsOf(items, petnums)
  const families = familyTags(items)
  return items.flatMap(({ id, petType, lore }) => {
    if (petType === undefined) {
      return []
    }
    const family = families.get(id)
    const petLevels = levels.get(id)
    return [{ id, ...(family && { family }), lore, ...(petLevels && { levels: petLevels }) }]
  })
}

/** A Kat upgrade as {@link unusableUpgrades} reads it, numbered or not. */
type Upgrade = Pick<KatRecipe, 'output' | 'costs'>

/**
 * Finds the Kat upgrades a Kat chain can't follow. Each upgrade must make a pet and cost exactly
 * one pet, of a lower rarity, so the chain goes on from that pet and ends. Of the upgrades to one
 * pet that do, only the first can be used.
 *
 * @param upgrades - The upgrades, in the data's order.
 * @param pets - Every pet.
 * @param items - Every item, for the pets' rarities.
 * @returns Why each unusable upgrade is one, by the upgrade, in the order given.
 */
export function unusableUpgrades(
  upgrades: ReadonlyArray<Upgrade>,
  pets: ReadonlyArray<Pick<PetRecord, 'id'>>,
  items: ReadonlyArray<Pick<ItemRecord, 'id' | 'rarity'>>,
): ReadonlyMap<Upgrade, string> {
  const petIds = new Set(pets.map(({ id }) => id))
  const ranks = new Map(
    items.flatMap(({ id, rarity }) => (petIds.has(id) ? [[id, RARITIES.indexOf(rarity)] as const] : [])),
  )
  const made = new Set<string>()
  const problemOf = ({ output, costs }: Upgrade): string | undefined => {
    const rank = ranks.get(output)
    if (rank === undefined) {
      return 'makes no pet'
    }
    const [input, ...others] = costs.flatMap((cost) => (cost.kind === 'item' ? (ranks.get(cost.id) ?? []) : []))
    if (input === undefined || others.length > 0) {
      return "doesn't cost exactly one pet"
    }
    if (input >= rank) {
      return "doesn't cost a pet of a lower rarity"
    }
    return made.has(output) ? 'comes after another upgrade to that pet' : undefined
  }
  const unusable = new Map<Upgrade, string>()
  for (const upgrade of upgrades) {
    const problem = problemOf(upgrade)
    if (problem === undefined) {
      made.add(upgrade.output)
    } else {
      unusable.set(upgrade, `The Kat upgrade to ${upgrade.output} ${problem}.`)
    }
  }
  return unusable
}
