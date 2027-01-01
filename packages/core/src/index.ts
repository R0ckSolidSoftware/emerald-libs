// The public API: re-exports only, listing every public name by module. A module's other
// exports are internal to the package: helpers that exist only for sibling modules stay
// off this list.
export {
  createItemCatalog,
  type CatalogData,
  type CatalogOptions,
  type GlyphSize,
  type ItemCatalog,
} from './catalog.ts';
// `summarize` stays internal: a catalog's summaries carry the category. `itemCategory` is for
// code with no catalog, such as the importer.
export {
  isStarred,
  itemCategory,
  ITEM_CATEGORIES,
  MOB_KINDS,
  MOB_TYPES,
  mobTypeLine,
  type ItemCategory,
  type MobKind,
  type MobType,
} from './category.ts';
export { DIGITS, codePointLabel } from './characters.ts';
export {
  CollectionSchema,
  SKILLS,
  type Collection,
  type Skill,
} from './collections.ts';
export {
  DetailBlockSchema,
  DetailTagSchema,
  ItemDetailsSchema,
  MarkerSchema,
  itemDetails,
  type DetailBlock,
  type DetailTag,
  type ItemDetails,
  type Marker,
} from './details.ts';
export {
  dropOddsKind,
  mobId,
  sortDropSources,
  type DropOddsKind,
} from './drops.ts';
export {
  KatChainSchema,
  KatChainStepSchema,
  forgedInputsOf,
  katChainOf,
  type KatChain,
  type KatChainStep,
} from './earlier-steps.ts';
export {
  EVENT_NAMES,
  EVENTS,
  EventPeriodSchema,
  GameEventSchema,
  MAYOR_PERKS,
  EventTagSchema,
  SKYBLOCK_MONTHS,
  type EventName,
  type EventPeriod,
  type GameEvent,
  type MayorPerk,
  type EventTag,
} from './gates.ts';
export {
  bookName,
  familyVariants,
  isLevelledBook,
  type BookName,
  type FamilyEvidence,
} from './family.ts';
export {
  FORGE_SLOTS,
  ForgeStepTimeSchema,
  ForgeTimeSchema,
  QUICK_FORGE_LEVELS,
  forgeReduction,
  forgeTime,
  type ForgeSetup,
  type ForgeStepTime,
  type ForgeTime,
} from './forge-time.ts';
export { SHARD_RARITIES } from './fusion.ts';
export type { Fusion, FusionKind, FusionPair, ShardOrigins } from './fusion.ts';
// `ShardCostSchema` and shard routing stay internal: a cost is read from a plan's options.
export { FusionOptionSchema, type FusionOption } from './fusion-routes.ts';
export {
  DigitGlyphsSchema,
  DigitTableSchema,
  GlyphSchema,
  GlyphTableSchema,
  ItemGlyphSchema,
  ItemGlyphsSchema,
  itemGlyphs,
  type DigitGlyphs,
  type DigitTable,
  type Glyph,
  type GlyphTable,
  type ItemGlyphs,
} from './glyphs.ts';
export {
  MutationRecordSchema,
  PlantRecordSchema,
  PlantSchema,
  PlantSiteSchema,
  RequirementSchema,
  SPECIAL_RULES,
  SURFACES,
  SpecialRuleSchema,
  SurfaceSchema,
  type MutationRecord,
  type Plant,
  type PlantRecord,
  type PlantSite,
  type Requirement,
  type SpecialRule,
  type Surface,
} from './greenhouse.ts';
// `ringSlots` stays internal: a layout's plants already stand in its target's ring.
export {
  FootprintSchema,
  GreenhouseLayoutSchema,
  PlacedPlantSchema,
  greenhouseLayout,
  type Footprint,
  type GreenhouseLayout,
  type PlacedPlant,
} from './greenhouse-layout.ts';
export { HuntSchema, huntsOfDrop, type Hunt } from './hunting.ts';
export {
  GENERATED_ICON_PATH_PREFIX,
  generatedGlyphFile,
  generatedIconFile,
  generatedIconPath,
  isGeneratedIconFile,
  MODEL_SIZES,
  type ModelSize,
} from './icon-path.ts';
export { FloorXpSchema, type FloorXp } from './floor-xp.ts';
export {
  LevelCurveSchema,
  LevelGoalSchema,
  LevelProgressSchema,
  levelForXp,
  levelGoal,
  xpForLevel,
  type LevelCurve,
  type LevelGoal,
  type LevelProgress,
} from './level-curve.ts';
// `styledName` stays internal: a catalog's answers already carry styled names.
// `fromRoman` and `toRoman` are for the importer, which matches levels to names.
export {
  DEFAULT_LEVEL_STYLE,
  LEVEL_STYLES,
  fromRoman,
  isLevelStyle,
  toRoman,
  type LevelStyle,
} from './shared/level-style.ts';
export {
  ChestLootSchema,
  DUNGEON_CHESTS,
  DungeonChestLootSchema,
  KUUDRA_TIERS,
  KuudraChestLootSchema,
  type ChestLoot,
  type DungeonChestLoot,
  type KuudraChestLoot,
  type KuudraTier,
} from './chest-loot.ts';
export { MinedBlockSchema, type MinedBlock } from './mined-blocks.ts';
export {
  CRAFT_SLOTS,
  CompletenessSchema,
  AnvilRecipeSchema,
  BrewRecipeSchema,
  CraftCostSchema,
  CraftRecipeSchema,
  DropSourceSchema,
  ForgeRecipeSchema,
  IconSchema,
  ItemSchema,
  KatRecipeSchema,
  MobHealthSchema,
  MobVariantSchema,
  NpcRecipeSchema,
  RECIPE_KINDS,
  RecipeIssueSchema,
  RecipeSchema,
  StoredDropSourceSchema,
  TradeCostSchema,
  TradeRecipeSchema,
  completenessOf,
  type AnvilRecipe,
  type BrewRecipe,
  type Completeness,
  type CraftCost,
  type CraftRecipe,
  type CraftSlot,
  type DropSource,
  type ForgeRecipe,
  type Icon,
  type Item,
  type KatRecipe,
  type MobHealth,
  type MobVariant,
  type NpcRecipe,
  type Recipe,
  type RecipeIssue,
  type RecipeKind,
  type StoredDropSource,
  type TradeCost,
  type TradeRecipe,
} from './model.ts';
export { PetLevelsSchema, petValueAt, type PetLevels } from './pet.ts';
export {
  NpcRecordSchema,
  type Coordinates,
  type NpcPlace,
  type NpcRecord,
} from './places.ts';
export {
  ItemPlanSchema,
  itemPlan,
  PlanMaterialSchema,
  PlanStepSchema,
  PlanTotalsSchema,
  priceFor,
  PurchaseSchema,
  type ItemPlan,
  type PlanMaterial,
  type PlanStep,
  type PlanTotals,
  type Purchase,
} from './plan.ts';
export { SafariSchema, type Safari } from './safari.ts';
export {
  SearchPageSchema,
  SearchRowSchema,
  type SearchPage,
  type SearchRow,
} from './search-schema.ts';
export type { SearchFilter } from './search.ts';
export {
  SHARD_CATEGORIES,
  SKILL_TABS,
  ShardCategorySchema,
  ShardRaritySchema,
  ShardRecipeSchema,
  ShardRecordSchema,
  ShardRequirementSchema,
  ShardTokenSchema,
  SkillTabSchema,
  type ShardCategory,
  type ShardRarity,
  type ShardRecipe,
  type ShardRecord,
  type ShardRequirement,
  type ShardToken,
  type SkillTab,
} from './shard.ts';
export {
  SkillActionSchema,
  XP_ACTIONS,
  XP_SKILLS,
  type SkillAction,
  type XpAction,
  type XpSkill,
} from './skill-actions.ts';
export {
  SLAYERS,
  SlayerGoalSchema,
  SlayerGoalTierSchema,
  SlayerRecordSchema,
  SlayerTierSchema,
  slayerGoal,
  slayerLevel,
  type Slayer,
  type SlayerGoal,
  type SlayerGoalTier,
  type SlayerRecord,
  type SlayerTier,
} from './slayer.ts';
export {
  CoverageEntrySchema,
  HypixelReleaseSchema,
  MetaSchema,
  SnapshotSchema,
  type CoverageEntry,
  type HypixelRelease,
  type Meta,
  type Snapshot,
} from './snapshot.ts';
export {
  ListedSourceSchema,
  sourceLinesOf,
  unplacedSourceLines,
  type ListedSource,
  type SourceLine,
} from './sources.ts';
export {
  STAT_COLOURS,
  StatColourSchema,
  StatLookSchema,
  StatTableSchema,
  isPrivateUse,
  type StatColour,
  type StatLook,
  type StatTable,
} from './stats.ts';
export {
  ItemCategorySchema,
  MobKindSchema,
  MobTypeSchema,
  LevelStyleSchema,
  FamilyTagSchema,
  type FamilyTag,
  FamilyMemberSchema,
  ItemSummarySchema,
  RelatedItemSchema,
  toSummary,
  type FamilyMember,
  type ItemSummary,
  type RelatedItem,
} from './summary.ts';
// `PLANNABLE` stays internal: a way's own `plannable` flag answers it.
export {
  LISTED_METHODS,
  MAKE_STATIONS,
  MakeTagSchema,
  OBTAIN_GROUPS,
  ObtainTagSchema,
  ShardInputSchema,
  ShardPairSchema,
  StepWaySchema,
  WaySchema,
  givesItem,
  itemWays,
  type ListedMethod,
  type ListedWay,
  type MakeStation,
  type MakeTag,
  type ObtainGroup,
  type ObtainMethod,
  type ObtainTag,
  type ShardInput,
  type ShardPair,
  type StepWay,
  type Way,
  type WayEvidence,
} from './ways.ts';
export type { DeepReadonly } from './shared/deep-readonly.ts';
export { RARITIES, type Rarity } from './shared/rarities.ts';
export {
  CostSchema,
  IdSchema,
  ImmutableArray,
  RaritySchema,
  type Cost,
} from './shared/schema.ts';
export { SCHEMA_VERSION } from './shared/schema-version.ts';
