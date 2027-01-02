import type { DeepReadonly } from '../../shared/deep-readonly.ts'
import { groupBy } from '../../shared/group-by.ts'
import { once } from '../../shared/once.ts'
import { costItems } from '../../shared/recipe.ts'
import { petValueAt } from './pet-value.ts'
import type { KatChainStep, KatRecipe, PetRecord, PetsData } from './schema.ts'

/**
 * Lookups over the pets and their Kat upgrades. Results are shared with every caller; they are
 * read-only types, not frozen objects.
 */
export type Pets = {
  /** Every pet, each rarity a record of its own, in the data's order. */
  readonly all: () => DeepReadonly<Array<PetRecord>>
  /** One pet, or `undefined` for an id that is no pet. */
  readonly get: (petId: string) => DeepReadonly<PetRecord> | undefined
  /**
   * A pet's lore at a level: each placeholder, such as `{DEFENSE}`, replaced by its value as
   * {@link petValueAt} calculates it. Lore without placeholders is returned as it is.
   *
   * @remarks
   * A value is written with thousands grouped and rounded to two decimals, or to three significant
   * digits where those keep more, as for `0.0002`. The data's own values need no more, so both
   * ends of a pet's range read as the data has them.
   *
   * @param petId - The pet.
   * @param level - The level, within the pet's `levels`. One outside them is not refused: each
   * value continues along its line.
   * @returns The lore's lines, or `undefined` for an id that is no pet.
   */
  readonly loreAt: (petId: string, level: number) => ReadonlyArray<string> | undefined
  /**
   * The Kat upgrades that lead to a pet, lowest first. The last is the pet's own upgrade; the one
   * before it makes that upgrade's pet input. Empty for a pet Kat makes no upgrade to.
   */
  readonly katChainTo: (petId: string) => ReadonlyArray<KatChainStep>
  /** Every Kat upgrade whose costs include the item, each once, in the data's order. */
  readonly katUpgradesUsing: (itemId: string) => DeepReadonly<Array<KatRecipe>>
}

/** A value placeholder in a pet's lore, such as `{DEFENSE}` or `{0}`. */
const PLACEHOLDER = /\{([A-Za-z0-9_]+)\}/g

/** Writes a pet's value as {@link Pets.loreAt} describes. */
const valueText = (value: number) =>
  value.toLocaleString('en', {
    maximumFractionDigits: 2,
    maximumSignificantDigits: 3,
    roundingPriority: 'morePrecision',
  })

/**
 * Builds the pets' lookups, each index on first use.
 *
 * @param records - The content of `pets.json`, which the importer checked. The lookups trust it,
 * so other records must pass `PetsDataSchema`, no two pets may share an id, no two upgrades may
 * make the same pet, and each must cost exactly one pet, of a lower rarity.
 */
export function createPets({ pets, upgrades }: Omit<PetsData, 'schemaVersion'>): Pets {
  const byId = once(() => new Map(pets.map((pet) => [pet.id, pet])))
  const byOutput = once(() => new Map(upgrades.map((recipe) => [recipe.output, recipe])))
  const byCost = once(() => groupBy(upgrades, costItems))
  const katChainTo: Pets['katChainTo'] = (petId) => {
    const recipe = byOutput().get(petId)
    // The input is always a lower rarity, so the walk ends.
    const petInput = recipe && [...costItems(recipe)].find((item) => byId().has(item))
    return recipe && petInput !== undefined ? [...katChainTo(petInput), { recipe, petInput }] : []
  }
  return {
    all: () => pets,
    get: (petId) => byId().get(petId),
    loreAt: (petId, level) => {
      const { lore, levels } = byId().get(petId) ?? {}
      return levels
        ? lore?.map((line) =>
            line.replaceAll(PLACEHOLDER, (placeholder, name: string) => {
              const value = levels.values[name]
              return value ? valueText(petValueAt(levels, value, level)) : placeholder
            }),
          )
        : lore
    },
    katChainTo,
    katUpgradesUsing: (itemId) => byCost().get(itemId) ?? [],
  }
}
