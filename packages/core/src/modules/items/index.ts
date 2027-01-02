// The `@r0cksolid/emerald-core/items` entry, for the items and their lore: re-exports only,
// listing every public name.
export {
  ITEM_CATEGORIES,
  MARKERS,
  MOB_KINDS,
  MOB_TYPES,
  SKILLS,
  STAT_COLOURS,
  type ItemCategory,
  type Marker,
  type MobKind,
  type MobType,
  type Skill,
  type StatColour,
} from './constants.ts'
export { loreDetails } from './details.ts'
export { PET_RARITIES, familyVariants } from './family.ts'
export { createItems, type Items, type ItemsOptions } from './items.ts'
export { createLore, type Lore } from './lore.ts'
export { mobTypeLine } from './mob-types.ts'
export { isStarred, type SearchFilter } from './search.ts'
export { isPrivateUse, packStatSymbols } from './stat-symbols.ts'
export {
  CollectionSchema,
  DetailBlockSchema,
  DetailTagSchema,
  FamilyMemberSchema,
  ItemCategorySchema,
  ItemRecordSchema,
  ItemSummarySchema,
  ItemsDataSchema,
  LevelStyleSchema,
  LoreDataSchema,
  LoreDetailsSchema,
  LoreRecordSchema,
  MarkerSchema,
  MinedBlockSchema,
  MobKindSchema,
  MobTypeSchema,
  RelatedItemSchema,
  SearchPageSchema,
  SearchRowSchema,
  StatColourSchema,
  StatLookSchema,
  StatTableSchema,
  type Collection,
  type DetailBlock,
  type DetailTag,
  type FamilyMember,
  type ItemRecord,
  type ItemSummary,
  type ItemsData,
  type LoreData,
  type LoreDetails,
  type LoreRecord,
  type MinedBlock,
  type RelatedItem,
  type SearchPage,
  type SearchRow,
  type StatLook,
  type StatTable,
} from './schema.ts'
export type { DeepReadonly } from '../../shared/deep-readonly.ts'
export type { LevelStyle } from '../../shared/level-style.ts'
export type { Rarity } from '../../shared/rarities.ts'
export type { FamilyTag } from '../../shared/schema.ts'
