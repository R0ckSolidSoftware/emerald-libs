// The taxonomy of how an item comes to exist, and the query that sorts an item's records
// into it. Records keep their snapshot shapes; only their place is derived here.
import { Type, type Static, type TSchema } from 'typebox';
import type { DeepReadonly, ItemCatalog } from './catalog.ts';
import { sortDropSources } from './drops.ts';
import type { FusionPair } from './fusion.ts';
import {
  CraftRecipeSchema,
  DropSourceSchema,
  ForgeRecipeSchema,
  IdSchema,
  ImmutableArray,
  KatRecipeSchema,
  NpcRecipeSchema,
  TradeRecipeSchema,
  type Recipe,
} from './model.ts';
import type { ShardRecord } from './shard.ts';

/**
 * Obtain's groups and each group's methods, in taxonomy order.
 *
 * @remarks
 * Only methods the snapshot holds data for are listed; the item catalog doc names the
 * rest, which join once an import fills them.
 */
export const OBTAIN_GROUPS = {
  activities: [
    'mobDrops',
    'slayers',
    'dungeons',
    'glaciteMineshafts',
    'gathering',
    'hunting',
  ],
  buy: ['npcShopsAndTrades'],
  openAndBreakDown: ['openingContainers'],
} as const;
export type ObtainGroup = keyof typeof OBTAIN_GROUPS;
type MethodOf<Group extends ObtainGroup> =
  (typeof OBTAIN_GROUPS)[Group][number];
export type ObtainMethod = MethodOf<ObtainGroup>;

/** Make's stations, in taxonomy order. Each makes a new catalog id. */
export const MAKE_STATIONS = [
  'crafting',
  'forging',
  'kat',
  'shardFusion',
] as const;
export type MakeStation = (typeof MAKE_STATIONS)[number];

/**
 * Whether each station is plannable: the same inputs always give the same output, on
 * demand. A station that can fail, such as rune fusion, is not.
 */
export const PLANNABLE: Readonly<Record<MakeStation, boolean>> = {
  crafting: true,
  forging: true,
  kat: true,
  shardFusion: true,
};

/** A way's tags. None exist yet, so every list is empty. */
const TagsSchema = ImmutableArray(Type.Never());

/** A way under Obtain, holding one record of its method. */
const obtainWay = <
  Group extends ObtainGroup,
  Method extends MethodOf<Group>,
  RecordSchema extends TSchema,
>(
  group: Group,
  method: Method,
  record: RecordSchema,
) =>
  Type.Object(
    {
      branch: Type.Literal('obtain'),
      group: Type.Literal(group),
      method: Type.Literal(method),
      record,
      tags: TagsSchema,
    },
    { additionalProperties: false },
  );

/** A way under Make, holding one record of its station. */
const makeWay = <Station extends MakeStation, RecordSchema extends TSchema>(
  station: Station,
  record: RecordSchema,
) =>
  Type.Object(
    {
      branch: Type.Literal('make'),
      method: Type.Literal(station),
      plannable: Type.Boolean(),
      record,
      tags: TagsSchema,
    },
    { additionalProperties: false },
  );

/** One input of a fusion: a shard's item id, and how many of it the Fusion Machine takes. */
export const ShardInputSchema = Type.Object(
  { id: IdSchema, amount: Type.Integer({ minimum: 1 }) },
  { additionalProperties: false },
);
export type ShardInput = Static<typeof ShardInputSchema>;

/** Two shards the Fusion Machine fuses, the origin first, then its partner. */
export const ShardPairSchema = Type.Immutable(
  Type.Tuple([ShardInputSchema, ShardInputSchema]),
);
export type ShardPair = Static<typeof ShardPairSchema>;

/** A fusion pair as a way states it: each shard's id and the amount the machine takes. */
const shardPair = ({ origin, partner }: FusionPair): ShardPair => {
  const input = ({ id, inputAmount }: ShardRecord) => ({
    id,
    amount: inputAmount,
  });
  return [input(origin), input(partner)];
};

const ActivityWaySchema = Type.Union([
  obtainWay('activities', 'mobDrops', DropSourceSchema),
  obtainWay('activities', 'slayers', DropSourceSchema),
  obtainWay('activities', 'dungeons', DropSourceSchema),
  obtainWay('activities', 'glaciteMineshafts', DropSourceSchema),
  obtainWay('activities', 'gathering', DropSourceSchema),
  // A shard's Attribute Menu lines on hunting it, as one fact about the item.
  obtainWay(
    'activities',
    'hunting',
    Type.Object(
      { huntingLines: ImmutableArray(Type.String()) },
      { additionalProperties: false },
    ),
  ),
]);
const BuyWaySchema = obtainWay(
  'buy',
  'npcShopsAndTrades',
  Type.Union([NpcRecipeSchema, TradeRecipeSchema]),
);
const OpenWaySchema = obtainWay(
  'openAndBreakDown',
  'openingContainers',
  DropSourceSchema,
);
const CraftingWaySchema = makeWay('crafting', CraftRecipeSchema);
const ForgingWaySchema = makeWay('forging', ForgeRecipeSchema);
const KatWaySchema = makeWay('kat', KatRecipeSchema);
/**
 * A shard's fusion, as one fact about the item: the menu lines wording its Special
 * recipe, and the pairs whose ID fusion or Chameleon fusion makes it, kept apart. Both
 * lists put the highest-rarity origin first; the machine's three-output cap can hide
 * other pairs.
 */
const ShardFusionWaySchema = makeWay(
  'shardFusion',
  Type.Object(
    {
      fusingLines: ImmutableArray(Type.String()),
      idOrigins: ImmutableArray(ShardPairSchema),
      chameleonOrigins: ImmutableArray(ShardPairSchema),
    },
    { additionalProperties: false },
  ),
);

/**
 * One way to get an item: its place in the taxonomy, the record it comes from, unchanged,
 * and its tags. `method` names the place, so narrowing on it gives the record's type,
 * and a way lifted out of {@link ItemWays} still says where it belongs. The record is the
 * catalog's own, shared with every caller, so the type is read-only.
 */
export const WaySchema = Type.Union([
  ActivityWaySchema,
  BuyWaySchema,
  OpenWaySchema,
  CraftingWaySchema,
  ForgingWaySchema,
  KatWaySchema,
  ShardFusionWaySchema,
]);
export type Way = DeepReadonly<Static<typeof WaySchema>>;
type WayOf<Method extends Way['method']> = Extract<Way, { method: Method }>;

/**
 * Every way to get one item: Obtain by group and Make by station, each in taxonomy order.
 * Every list is present, so an item without ways has every list empty.
 */
export const ItemWaysSchema = Type.Object(
  {
    obtain: Type.Object(
      {
        activities: ImmutableArray(ActivityWaySchema),
        buy: ImmutableArray(BuyWaySchema),
        openAndBreakDown: ImmutableArray(OpenWaySchema),
      },
      { additionalProperties: false },
    ),
    make: Type.Object(
      {
        crafting: ImmutableArray(CraftingWaySchema),
        forging: ImmutableArray(ForgingWaySchema),
        kat: ImmutableArray(KatWaySchema),
        shardFusion: ImmutableArray(ShardFusionWaySchema),
      },
      { additionalProperties: false },
    ),
  },
  { additionalProperties: false },
);
export type ItemWays = DeepReadonly<Static<typeof ItemWaysSchema>>;

const obtain = <
  Group extends ObtainGroup,
  Method extends MethodOf<Group>,
  Data,
>(
  group: Group,
  method: Method,
  record: Data,
) => ({ branch: 'obtain' as const, group, method, record, tags: [] });

const make = <Station extends MakeStation, Data>(
  method: Station,
  record: Data,
) => ({
  branch: 'make' as const,
  method,
  plannable: PLANNABLE[method],
  record,
  tags: [],
});

type RecipeWay = WayOf<'npcShopsAndTrades' | 'crafting' | 'forging' | 'kat'>;

/**
 * Places one recipe in the taxonomy. Every recipe kind has a case, so a new kind fails to
 * compile here until it has a place.
 */
function recipeWay(recipe: DeepReadonly<Recipe>): RecipeWay {
  switch (recipe.kind) {
    case 'craft':
      return make('crafting', recipe);
    case 'forge':
      return make('forging', recipe);
    case 'kat':
      return make('kat', recipe);
    case 'npc':
    case 'trade':
      return obtain('buy', 'npcShopsAndTrades', recipe);
  }
}

/**
 * Sorts an item's records into the taxonomy.
 *
 * @remarks
 * Craft, forge and Kat recipes go to their stations, and NPC offers and trades to Buy, in
 * snapshot order. Drop sources go to Mob drops, best odds first by
 * {@link sortDropSources}. A shard gets one Hunting way when it has hunting lines, and one
 * Shard fusion way when it has fusing lines or any origin pair.
 *
 * @param catalog - The item catalog.
 * @param id - The item's id.
 * @returns Its ways. An unknown id answers every list empty, as an item without ways does,
 * so a caller tells the two apart by looking the item up.
 */
export function itemWays(catalog: ItemCatalog, id: string): ItemWays {
  const recipeWays = catalog.recipesFor(id).map(recipeWay);
  const at = <Method extends RecipeWay['method']>(method: Method) =>
    recipeWays.filter(
      (way): way is Extract<RecipeWay, { method: Method }> =>
        way.method === method,
    );
  const origins = catalog.shardOf(id);
  const huntingLines = origins?.shard.huntingLines ?? [];
  const fuses =
    origins !== undefined &&
    (origins.shard.fusingLines.length > 0 ||
      origins.idOrigins.length > 0 ||
      origins.chameleonOrigins.length > 0);

  return {
    obtain: {
      activities: [
        ...sortDropSources(catalog.dropSourcesFor(id)).map((source) =>
          obtain('activities', 'mobDrops', source),
        ),
        ...(huntingLines.length > 0
          ? [obtain('activities', 'hunting', { huntingLines })]
          : []),
      ],
      buy: at('npcShopsAndTrades'),
      openAndBreakDown: [],
    },
    make: {
      crafting: at('crafting'),
      forging: at('forging'),
      kat: at('kat'),
      shardFusion: fuses
        ? [
            make('shardFusion', {
              fusingLines: origins.shard.fusingLines,
              idOrigins: origins.idOrigins.map(shardPair),
              chameleonOrigins: origins.chameleonOrigins.map(shardPair),
            }),
          ]
        : [],
    },
  };
}
