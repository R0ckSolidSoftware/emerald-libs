// The public API: re-exports only, listing every public name by module. A module's other
// exports are internal to the package: helpers that exist only for sibling modules stay
// off this list.
export { createItemCatalog, type CatalogData, type CatalogOptions, type ItemCatalog } from './catalog.ts'
export { bookName, type BookName } from './modules/items/book-name.ts'
export { itemDetails } from './details.ts'
export { ItemDetailsSchema, type ItemDetails } from './details-schema.ts'
export { EVENT_NAMES, EVENTS, MAYOR_PERKS, SKYBLOCK_MONTHS, type EventName, type MayorPerk } from './ways/gates.ts'
export {
  EventPeriodSchema,
  EventTagSchema,
  GameEventSchema,
  type EventPeriod,
  type EventTag,
  type GameEvent,
} from './ways/gates-schema.ts'
export { huntsOfDrop } from './ways/hunting.ts'
// `itemRecipes` stays internal: `itemWays` answers what makes an item.
export { RECIPE_KINDS, itemUses, type RecipeKind } from './item-recipes.ts'
// `styledName` stays internal: a catalog's answers already carry styled names.
// `fromRoman` and `toRoman` are for the importer, which matches levels to names.
export {
  DEFAULT_LEVEL_STYLE,
  LEVEL_STYLES,
  fromRoman,
  isLevelStyle,
  toRoman,
  type LevelStyle,
} from './shared/level-style.ts'
export { ItemRecipeSchema, type ItemRecipe } from './item-recipes-schema.ts'
export {
  CoverageEntrySchema,
  HypixelReleaseSchema,
  MetaSchema,
  type CoverageEntry,
  type HypixelRelease,
  type Meta,
} from './meta.ts'
export { sourceLinesOf, unplacedSourceLines, type SourceLine } from './ways/sources.ts'
// `PLANNABLE` stays internal: a way's own `plannable` flag answers it.
export {
  LISTED_METHODS,
  MAKE_STATIONS,
  OBTAIN_GROUPS,
  givesItem,
  itemWays,
  type ListedMethod,
  type ListedWay,
  type MakeStation,
  type ObtainGroup,
  type ObtainMethod,
} from './ways/ways.ts'
export {
  HuntSchema,
  ListedSourceSchema,
  MakeTagSchema,
  ObtainTagSchema,
  SafariSchema,
  ShardInputSchema,
  ShardPairSchema,
  WaySchema,
  type Hunt,
  type ListedSource,
  type MakeTag,
  type ObtainTag,
  type Safari,
  type ShardInput,
  type ShardPair,
  type Way,
  type WayEvidence,
} from './ways/ways-schema.ts'
export type { DeepReadonly } from './shared/deep-readonly.ts'
export { RARITIES, type Rarity } from './shared/rarities.ts'
export { CRAFT_SLOTS, completenessOf, type CraftSlot } from './shared/recipe.ts'
export {
  CompletenessSchema,
  CostSchema,
  FamilyTagSchema,
  IdSchema,
  ImmutableArray,
  RaritySchema,
  RecipeIssueSchema,
  type Completeness,
  type Cost,
  type FamilyTag,
  type RecipeIssue,
} from './shared/schema.ts'
export { SCHEMA_VERSION } from './shared/schema-version.ts'
