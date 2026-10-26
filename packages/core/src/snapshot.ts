import { Type, type Static } from 'typebox';
import { GlyphTableSchema } from './glyphs.ts';
import {
  DropSourceSchema,
  ImmutableArray,
  ItemSchema,
  RECIPE_KINDS,
  RecipeSchema,
} from './model.ts';
import { ShardRecordSchema } from './shard.ts';
import { StatTableSchema } from './stats.ts';

/** Snapshot format this build reads and writes. Bump it on any incompatible model change. */
export const SCHEMA_VERSION = 8;

export const SnapshotSchema = Type.Object(
  {
    schemaVersion: Type.Literal(SCHEMA_VERSION),
    items: ImmutableArray(ItemSchema),
    recipes: ImmutableArray(RecipeSchema),
    dropSources: ImmutableArray(DropSourceSchema),
    /** One record per attribute shard, lowest rarity first, then lower number. */
    shards: ImmutableArray(ShardRecordSchema),
    glyphs: GlyphTableSchema,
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
 * link of an item, and `stat` one stat line whose colour the stat table overrules, or a
 * fortune stat left without a glyph.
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
      pattern:
        '^https://resourcepacks\\.hypixel\\.net/SkyBlock/[0-9a-f-]+/[0-9]+\\.zip$',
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
    importedAt: Type.String(),
    /** Official resource pack pinned alongside the Minecraft release. */
    hypixel: HypixelReleaseSchema,
    /**
     * The Minecraft release whose client jar supplies build resources. The jar is
     * downloaded from Mojang and checked against `jarSha1` before resources are read.
     */
    minecraft: Type.Object(
      {
        version: Type.String({ minLength: 1 }),
        jarUrl: Type.String({
          pattern: '^https://piston-data\\.mojang\\.com/',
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
