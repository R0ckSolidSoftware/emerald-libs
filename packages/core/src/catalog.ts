import { createItems } from './modules/items/items.ts'
import type { Items, ItemsOptions } from './modules/items/items.ts'
import { createLore } from './modules/items/lore.ts'
import type { Lore } from './modules/items/lore.ts'
import type { ItemsData, LoreData } from './modules/items/schema.ts'
import { createGreenhouse } from './modules/greenhouse/greenhouse.ts'
import type { Greenhouse } from './modules/greenhouse/greenhouse.ts'
import type { GreenhouseData } from './modules/greenhouse/schema.ts'
import { createLevels } from './modules/levels/levels.ts'
import type { Levels } from './modules/levels/levels.ts'
import type { LevelsData } from './modules/levels/schema.ts'
import { createLoot } from './modules/loot/loot.ts'
import type { Loot } from './modules/loot/loot.ts'
import type { LootData } from './modules/loot/schema.ts'
import { createShards } from './modules/shards/shards.ts'
import type { Shards } from './modules/shards/shards.ts'
import type { ShardsData } from './modules/shards/schema.ts'
import { createNpcs } from './modules/npcs/npcs.ts'
import type { Npcs } from './modules/npcs/npcs.ts'
import type { NpcsData } from './modules/npcs/schema.ts'
import { createPets } from './modules/pets/pets.ts'
import type { Pets } from './modules/pets/pets.ts'
import type { PetsData } from './modules/pets/schema.ts'
import { createRecipes } from './modules/recipes/recipes.ts'
import type { Recipes } from './modules/recipes/recipes.ts'
import type { RecipesData } from './modules/recipes/schema.ts'
import { createMobs } from './modules/mobs/mobs.ts'
import type { Mobs } from './modules/mobs/mobs.ts'
import type { MobsData } from './modules/mobs/schema.ts'
import type { Meta } from './meta.ts'
import type { DeepReadonly } from './shared/deep-readonly.ts'
import { once } from './shared/once.ts'

/**
 * Synchronous lookups over the data files, in one group per module. A group is built when it is
 * first used.
 *
 * @remarks
 * Unknown ids answer `undefined` or an empty list and never throw. Results are
 * shared with every caller; they are read-only types, not frozen objects.
 */
export type ItemCatalog = {
  /** Where the records came from, and how many there are. */
  readonly meta: DeepReadonly<Meta>
  /** The items: their names, what kind of item each is, and the search over them. */
  readonly items: Items
  /** The items' lore, as text and read into structure. */
  readonly lore: Lore
  /** The Greenhouse's mutations and plants. */
  readonly greenhouse: Greenhouse
  /** The slayers, the Catacombs level curve, and what gives XP. */
  readonly levels: Levels
  /** The Catacombs' and Kuudra's reward chests, and what they hold. */
  readonly loot: Loot
  /** The attribute shards, and what the Fusion Machine makes of them. */
  readonly shards: Shards
  /** The NPCs: where they stand, and what they sell. */
  readonly npcs: Npcs
  /** The pets: their lore at any level, and the upgrades Kat makes between them. */
  readonly pets: Pets
  /** The crafting, Forge, Anvil and brewing recipes, and the trades. */
  readonly recipes: Recipes
  /** The mobs: their variants, and what each drops. */
  readonly mobs: Mobs
}

/** The choices a catalog is built with. */
export type CatalogOptions = ItemsOptions

/**
 * The records a catalog looks up, each property the content of the data file with its name. A
 * property is read once, when its group of lookups is first used, so a getter can parse it then.
 */
export type CatalogData = {
  readonly meta: Meta
  readonly items: ItemsData
  readonly lore: LoreData
  readonly greenhouse: GreenhouseData
  readonly levels: LevelsData
  readonly loot: LootData
  readonly shards: ShardsData
  readonly npcs: NpcsData
  readonly pets: PetsData
  readonly recipes: RecipesData
  readonly mobs: MobsData
}

/**
 * Builds the lookups over records that passed the importer's checks. They are trusted as they
 * are; each module's `create` function says what it expects of records from elsewhere.
 *
 * @param data - The records; see {@link CatalogData}.
 * @param options - What to build the lookups with; see {@link CatalogOptions}.
 */
export function createItemCatalog(data: CatalogData, options: CatalogOptions = {}): ItemCatalog {
  const meta = once(() => data.meta)
  const items = once(() => createItems(data.items, options))
  const lore = once(() => createLore(data.lore))
  const greenhouse = once(() => createGreenhouse(data.greenhouse))
  const levels = once(() => createLevels(data.levels))
  const loot = once(() => createLoot(data.loot))
  const shards = once(() => createShards(data.shards))
  const npcs = once(() => createNpcs(data.npcs))
  const pets = once(() => createPets(data.pets))
  const recipes = once(() => createRecipes(data.recipes))
  const mobs = once(() => createMobs(data.mobs))

  return {
    get meta() {
      return meta()
    },
    get items() {
      return items()
    },
    get lore() {
      return lore()
    },
    get greenhouse() {
      return greenhouse()
    },
    get levels() {
      return levels()
    },
    get loot() {
      return loot()
    },
    get shards() {
      return shards()
    },
    get npcs() {
      return npcs()
    },
    get pets() {
      return pets()
    },
    get recipes() {
      return recipes()
    },
    get mobs() {
      return mobs()
    },
  }
}
