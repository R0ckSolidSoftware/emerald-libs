import { Type } from 'typebox';
import type { Static } from 'typebox';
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
import { StatTableSchema } from './stats.ts';

/** Snapshot format this build reads and writes. Bump it on any incompatible model change. */
export const SCHEMA_VERSION = 19;

export const SnapshotSchema = Type.Object(
  {
    schemaVersion: Type.Literal(SCHEMA_VERSION),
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
  },
  { additionalProperties: false },
);
export type Snapshot = Static<typeof SnapshotSchema>;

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
export const CoverageEntrySchema = Type.Object(
  {
    kind: Type.Union([
      Type.Literal('file'),
      Type.Literal('recipe'),
      Type.Literal('link'),
      Type.Literal('ingredient'),
      Type.Literal('offer'),
      Type.Literal('drop'),
      Type.Literal('stat'),
      Type.Literal('collection'),
      Type.Literal('block'),
      Type.Literal('skillAction'),
      Type.Literal('anvilCap'),
      Type.Literal('mobHealth'),
    ]),
    file: Type.String(),
    reason: Type.String(),
  },
  { additionalProperties: false },
);
export type CoverageEntry = Static<typeof CoverageEntrySchema>;

/** The official SkyBlock pack selected during a deliberate source refresh. */
export const HypixelReleaseSchema = Type.Object(
  {
    deployId: Type.String({
      pattern: '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$',
    }),
    packFormat: Type.Integer({ minimum: 1 }),
    url: Type.String({
      pattern: String.raw`^https://resourcepacks\.hypixel\.net/SkyBlock/[0-9a-f-]+/[0-9]+\.zip$`,
    }),
    sha1: Type.String({ pattern: '^[0-9a-f]{40}$' }),
  },
  { additionalProperties: false },
);
export type HypixelRelease = Static<typeof HypixelReleaseSchema>;

/** Provenance written next to the snapshot by the same import run. */
export const MetaSchema = Type.Object(
  {
    schemaVersion: Type.Literal(SCHEMA_VERSION),
    neuRevision: Type.String({ minLength: 1 }),
    neuCommitDate: Type.String(),
    /** The SkyShards commit the shard records were read from. */
    skyshardsRevision: Type.String({ minLength: 1 }),
    skyshardsCommitDate: Type.String(),
    /** The SkyShards-Greenhouse commit the Greenhouse records were read from. */
    greenhouseRevision: Type.String({ minLength: 1 }),
    greenhouseCommitDate: Type.String(),
    importedAt: Type.String(),
    /** Official resource pack pinned alongside the Minecraft release. */
    hypixel: HypixelReleaseSchema,
    /**
     * Hypixel's collections resource the collection records were read from: the
     * `version` it states and the SHA-1 of the body as fetched.
     */
    collections: Type.Object(
      {
        version: Type.String({ minLength: 1 }),
        sha1: Type.String({ pattern: '^[0-9a-f]{40}$' }),
      },
      { additionalProperties: false },
    ),
    /**
     * Hypixel's items resource the skill action records were read from: the
     * `lastUpdated` time it states, in milliseconds since the epoch, and the SHA-1 of the
     * body as fetched.
     */
    itemsResource: Type.Object(
      {
        lastUpdated: Type.Integer({ minimum: 0 }),
        sha1: Type.String({ pattern: '^[0-9a-f]{40}$' }),
      },
      { additionalProperties: false },
    ),
    /**
     * What was read from the Hypixel SkyBlock Wiki. `pages` holds each page's revision id
     * by the title it was asked for, which can redirect to another page. `mobs` tells of the
     * two tables the mob variants' health was read from, which have no revision of their
     * own: the SHA-1 of each as fetched, when, and the wiki's newest revision then.
     */
    wiki: Type.Object(
      {
        pages: Type.Record(
          Type.String({ minLength: 1 }),
          Type.Integer({ minimum: 1 }),
        ),
        mobs: Type.Object(
          {
            newestRevision: Type.Integer({ minimum: 1 }),
            fetchedAt: Type.String(),
            variantsSha1: Type.String({ pattern: '^[0-9a-f]{40}$' }),
            statsSha1: Type.String({ pattern: '^[0-9a-f]{40}$' }),
          },
          { additionalProperties: false },
        ),
      },
      { additionalProperties: false },
    ),
    /**
     * The Minecraft release whose client jar supplies build resources. The jar is
     * downloaded from Mojang and checked against `jarSha1` before resources are read.
     */
    minecraft: Type.Object(
      {
        version: Type.String({ minLength: 1 }),
        jarUrl: Type.String({
          pattern: String.raw`^https://piston-data\.mojang\.com/`,
        }),
        jarSha1: Type.String({ pattern: '^[0-9a-f]{40}$' }),
      },
      { additionalProperties: false },
    ),
    /**
     * GNU Unifont, the game's fallback font, as the Minecraft release ships it: the
     * `minecraft/font/unifont.zip` object of the release's asset index. The index and the
     * zip are each checked against their SHA-1 before the font is read.
     */
    unifont: Type.Object(
      {
        /** The asset index's id, such as `34`. */
        assetIndexId: Type.String({ pattern: '^[0-9A-Za-z._-]+$' }),
        assetIndexSha1: Type.String({ pattern: '^[0-9a-f]{40}$' }),
        /** The zip's object hash, which also names its download. */
        sha1: Type.String({ pattern: '^[0-9a-f]{40}$' }),
      },
      { additionalProperties: false },
    ),
    counts: Type.Object(
      {
        items: Type.Integer({ minimum: 0 }),
        dropSources: Type.Integer({ minimum: 0 }),
        shards: Type.Integer({ minimum: 0 }),
        collections: Type.Integer({ minimum: 0 }),
        minedBlocks: Type.Integer({ minimum: 0 }),
        skillActions: Type.Integer({ minimum: 0 }),
        chestLoot: Type.Integer({ minimum: 0 }),
        mutations: Type.Integer({ minimum: 0 }),
        recipes: Type.Record(
          Type.Enum(RECIPE_KINDS),
          Type.Integer({ minimum: 0 }),
          { additionalProperties: false },
        ),
        /** Recipes of any kind whose completeness is `incomplete`. */
        incompleteRecipes: Type.Integer({ minimum: 0 }),
        /** Items by icon kind: the coverage of pictures. */
        icons: Type.Object(
          {
            generated: Type.Integer({ minimum: 0 }),
            head: Type.Integer({ minimum: 0 }),
            none: Type.Integer({ minimum: 0 }),
          },
          { additionalProperties: false },
        ),
      },
      { additionalProperties: false },
    ),
    skipped: ImmutableArray(CoverageEntrySchema),
  },
  { additionalProperties: false },
);
export type Meta = Static<typeof MetaSchema>;
