import { z } from 'zod';
import { CollectionSchema } from './collections.ts';
import { FloorXpSchema } from './floor-xp.ts';
import { DigitTableSchema, GlyphTableSchema } from './glyphs.ts';
import { MutationRecordSchema, PlantRecordSchema } from './greenhouse.ts';
import { ChestLootSchema } from './chest-loot.ts';
import { MinedBlockSchema } from './mined-blocks.ts';
import {
  ImmutableArray,
  ItemSchema,
  MobVariantSchema,
  RECIPE_KINDS,
  RecipeSchema,
  StoredDropSourceSchema,
} from './model.ts';
import { LevelCurveSchema } from './level-curve.ts';
import { IslandTableSchema, NpcRecordSchema } from './places.ts';
import { ShardRecordSchema } from './shard.ts';
import { SlayerRecordSchema } from './slayer.ts';
import { SkillActionSchema } from './skill-actions.ts';
import { SCHEMA_VERSION } from './snapshot-file.ts';
import { StatTableSchema } from './stats.ts';

export { SCHEMA_VERSION } from './snapshot-file.ts';

export const SnapshotSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  items: ImmutableArray(ItemSchema),
  recipes: ImmutableArray(RecipeSchema),
  /** One record per mob variant, by the name of its mob's file, then by tier. */
  mobVariants: ImmutableArray(MobVariantSchema),
  /** Each names its mob variant by id; the catalog joins the two into a `DropSource`. */
  dropSources: ImmutableArray(StoredDropSourceSchema),
  /** Every island NEU names, which mob variants and NPCs name by id. */
  islands: IslandTableSchema,
  /** One record per NPC NEU places on an island, by the name of its file. */
  npcs: ImmutableArray(NpcRecordSchema),
  /** One record per attribute shard, lowest rarity first, then lower number. */
  shards: ImmutableArray(ShardRecordSchema),
  /** One record per collection item, by skill in `SKILLS` order, then by item id. */
  collections: ImmutableArray(CollectionSchema),
  /** One record per NEU mining block file, by the file's path. */
  minedBlocks: ImmutableArray(MinedBlockSchema),
  /** One record per item, skill and action Hypixel's items resource awards XP for, by item id, then skill and action in `XP_SKILLS` and `XP_ACTIONS` order. */
  skillActions: ImmutableArray(SkillActionSchema),
  /** One record per row of a reward chest's loot table: the Catacombs' by floor and mode, then Kuudra's by tier, each in the wiki page's order. */
  chestLoot: ImmutableArray(ChestLootSchema),
  /** The XP each Catacombs level takes; see docs/ITEMS.md, "Catacombs levels". */
  catacombs: LevelCurveSchema,
  /** One record per Catacombs floor and mode the wiki states a run's XP for, by floor, the normal mode before Master Mode. */
  floorXp: ImmutableArray(FloorXpSchema),
  /** One record per Greenhouse mutation, in the source's order. */
  mutations: ImmutableArray(MutationRecordSchema),
  /** One record per Greenhouse plant that is not a mutation, in the source's order. */
  plants: ImmutableArray(PlantRecordSchema),
  /** One record per slayer, in `SLAYERS` order. */
  slayers: ImmutableArray(SlayerRecordSchema),
  glyphs: GlyphTableSchema,
  /** The digits a stack count is drawn with, apart from the glyphs of item text. */
  digits: DigitTableSchema,
  stats: StatTableSchema,
});
export type Snapshot = z.infer<typeof SnapshotSchema>;

/**
 * One thing the importer left out, so nothing is dropped silently.
 *
 * @remarks
 * `kind` names what was left out: `file` is a whole item file, `recipe` a recipe other
 * than an NPC offer, `offer` one line of an NPC's shop, `ingredient` one cost of a recipe
 * that was kept without it, `drop` one line of a mob's drop table, `link` one wiki
 * link of an item, `stat` one stat line whose colour the stat table overrules, or a
 * fortune stat left without a glyph, `collection` one item of Hypixel's collections
 * resource, whose `file` is `collections`, `block` one NEU mining block whose drop has
 * no item file, `skillAction` one item of Hypixel's items resource that awards skill
 * XP, whose `file` is `items`, and `anvilCap` one enchantment whose wiki page, its `file`,
 * states no Anvil cap, so its books combine up to the Enchantment Table's highest level.
 * `mobHealth` is one mob variant without health, whose `file` is its mob's item file, or
 * the healths of one wiki page, its `file`, that belong to no variant of the mob.
 */
export const CoverageEntrySchema = z.strictObject({
  kind: z.enum([
    'file',
    'recipe',
    'link',
    'ingredient',
    'offer',
    'drop',
    'stat',
    'collection',
    'block',
    'skillAction',
    'anvilCap',
    'mobHealth',
  ]),
  file: z.string(),
  reason: z.string(),
});
export type CoverageEntry = z.infer<typeof CoverageEntrySchema>;

/** The official SkyBlock pack selected during a deliberate source refresh. */
export const HypixelReleaseSchema = z.strictObject({
  deployId: z.string().regex(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/),
  packFormat: z.int().min(1),
  url: z
    .string()
    .regex(
      /^https:\/\/resourcepacks\.hypixel\.net\/SkyBlock\/[0-9a-f-]+\/[0-9]+\.zip$/,
    ),
  sha1: z.string().regex(/^[0-9a-f]{40}$/),
});
export type HypixelRelease = z.infer<typeof HypixelReleaseSchema>;

/** Provenance written next to the snapshot by the same import run. */
export const MetaSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  neuRevision: z.string().min(1),
  neuCommitDate: z.string(),
  /** The SkyShards commit the shard records were read from. */
  skyshardsRevision: z.string().min(1),
  skyshardsCommitDate: z.string(),
  /** The SkyShards-Greenhouse commit the Greenhouse records were read from. */
  greenhouseRevision: z.string().min(1),
  greenhouseCommitDate: z.string(),
  importedAt: z.string(),
  /** Official resource pack pinned alongside the Minecraft release. */
  hypixel: HypixelReleaseSchema,
  /**
   * Hypixel's collections resource the collection records were read from: the
   * `version` it states and the SHA-1 of the body as fetched.
   */
  collections: z.strictObject({
    version: z.string().min(1),
    sha1: z.string().regex(/^[0-9a-f]{40}$/),
  }),
  /**
   * Hypixel's items resource the skill action records were read from: the
   * `lastUpdated` time it states, in milliseconds since the epoch, and the SHA-1 of the
   * body as fetched.
   */
  itemsResource: z.strictObject({
    lastUpdated: z.int().min(0),
    sha1: z.string().regex(/^[0-9a-f]{40}$/),
  }),
  /**
   * What was read from the Hypixel SkyBlock Wiki. `pages` holds each page's revision id
   * by the title it was asked for, which can redirect to another page. `mobs` tells of the
   * two tables the mob variants' health was read from, which have no revision of their
   * own: the SHA-1 of each as fetched, when, and the wiki's newest revision then.
   */
  wiki: z.strictObject({
    pages: z.record(z.string().min(1), z.int().min(1)),
    mobs: z.strictObject({
      newestRevision: z.int().min(1),
      fetchedAt: z.string(),
      variantsSha1: z.string().regex(/^[0-9a-f]{40}$/),
      statsSha1: z.string().regex(/^[0-9a-f]{40}$/),
    }),
  }),
  /**
   * The Minecraft release whose client jar supplies build resources. The jar is
   * downloaded from Mojang and checked against `jarSha1` before resources are read.
   */
  minecraft: z.strictObject({
    version: z.string().min(1),
    jarUrl: z.string().regex(/^https:\/\/piston-data\.mojang\.com\//),
    jarSha1: z.string().regex(/^[0-9a-f]{40}$/),
  }),
  /**
   * GNU Unifont, the game's fallback font, as the Minecraft release ships it: the
   * `minecraft/font/unifont.zip` object of the release's asset index. The index and the
   * zip are each checked against their SHA-1 before the font is read.
   */
  unifont: z.strictObject({
    /** The asset index's id, such as `34`. */
    assetIndexId: z.string().regex(/^[0-9A-Za-z._-]+$/),
    assetIndexSha1: z.string().regex(/^[0-9a-f]{40}$/),
    /** The zip's object hash, which also names its download. */
    sha1: z.string().regex(/^[0-9a-f]{40}$/),
  }),
  counts: z.strictObject({
    items: z.int().min(0),
    dropSources: z.int().min(0),
    shards: z.int().min(0),
    collections: z.int().min(0),
    minedBlocks: z.int().min(0),
    skillActions: z.int().min(0),
    chestLoot: z.int().min(0),
    mutations: z.int().min(0),
    recipes: z.record(z.enum(RECIPE_KINDS), z.int().min(0)),
    /** Recipes of any kind whose completeness is `incomplete`. */
    incompleteRecipes: z.int().min(0),
    /** Items by icon kind: the coverage of pictures. */
    icons: z.strictObject({
      generated: z.int().min(0),
      head: z.int().min(0),
      none: z.int().min(0),
    }),
  }),
  skipped: ImmutableArray(CoverageEntrySchema),
});
export type Meta = z.infer<typeof MetaSchema>;
