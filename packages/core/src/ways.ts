// The taxonomy of how an item comes to exist, and the query that sorts an item's records
// into it. Records keep their snapshot shapes; only their place is derived here.
import { Type, type Static, type TSchema } from 'typebox';
import type { DeepReadonly, ItemCatalog } from './catalog.ts';
import { CollectionSchema } from './collections.ts';
import { sortDropSources } from './drops.ts';
import { dropTagsOf, EventTagSchema, offerTagsOf } from './events.ts';
import { earlierTierInputOf } from './family.ts';
import type { FusionPair } from './fusion.ts';
import { HuntSchema, huntOf, huntsOfDrop, type Hunt } from './hunting.ts';
import {
  CraftRecipeSchema,
  DropSourceSchema,
  ForgeRecipeSchema,
  IdSchema,
  ImmutableArray,
  KatRecipeSchema,
  NpcRecipeSchema,
  TradeRecipeSchema,
  type DropSource,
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
    'gathering',
    'mobDrops',
    'slayers',
    'dungeons',
    'glaciteMineshafts',
    'treeGifts',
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

/**
 * A recipe's tag when it takes an earlier tier of its output, such as a lower pet rarity,
 * minion tier or book level (see {@link earlierTierInputOf}). A Make way and an NPC offer
 * or trade can both carry it.
 */
const UpgradeTagSchema = Type.Object(
  { kind: Type.Literal('upgrade') },
  { additionalProperties: false },
);

type UpgradeTag = Static<typeof UpgradeTagSchema>;

/** The facts a Make way can carry: only `upgrade`. */
export const MakeTagSchema = Type.Union([UpgradeTagSchema]);
export type MakeTag = Static<typeof MakeTagSchema>;

/** The facts an Obtain way can carry: its gates (see {@link EventTagSchema}) and `upgrade`. */
export const ObtainTagSchema = Type.Union([EventTagSchema, UpgradeTagSchema]);
export type ObtainTag = Static<typeof ObtainTagSchema>;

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
      tags: ImmutableArray(ObtainTagSchema),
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
      tags: ImmutableArray(MakeTagSchema),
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
  obtainWay('activities', 'slayers', DropSourceSchema),
  obtainWay('activities', 'dungeons', DropSourceSchema),
  obtainWay('activities', 'glaciteMineshafts', DropSourceSchema),
  obtainWay('activities', 'treeGifts', DropSourceSchema),
  // A collection item, gathered by hand in its skill.
  obtainWay('activities', 'gathering', CollectionSchema),
  obtainWay('activities', 'mobDrops', DropSourceSchema),
  // One method of hunting a shard, and the mob it is hunted from when a drop table names one.
  obtainWay(
    'activities',
    'hunting',
    Type.Object(
      { hunt: HuntSchema, mob: Type.Optional(DropSourceSchema.properties.mob) },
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
  tags: readonly ObtainTag[] = [],
) => ({ branch: 'obtain' as const, group, method, record, tags });

const make = <Station extends MakeStation, Data>(
  method: Station,
  record: Data,
  tags: readonly MakeTag[] = [],
) => ({
  branch: 'make' as const,
  method,
  plannable: PLANNABLE[method],
  record,
  tags,
});

type RecipeWay = WayOf<'npcShopsAndTrades' | 'crafting' | 'forging' | 'kat'>;

/**
 * Places one recipe in the taxonomy, tagging it as an upgrade when it takes an earlier
 * tier of its output. Every recipe kind has a case, so a new kind fails to
 * compile here until it has a place.
 */
function recipeWay(
  catalog: ItemCatalog,
  recipe: DeepReadonly<Recipe>,
): RecipeWay {
  const upgrade: UpgradeTag[] = earlierTierInputOf(
    recipe,
    (id) => catalog.summaryOf(id)?.family,
  )
    ? [{ kind: 'upgrade' }]
    : [];
  switch (recipe.kind) {
    case 'craft':
      return make('crafting', recipe, upgrade);
    case 'forge':
      return make('forging', recipe, upgrade);
    case 'kat':
      return make('kat', recipe, upgrade);
    case 'npc':
    case 'trade':
      return obtain('buy', 'npcShopsAndTrades', recipe, [
        ...offerTagsOf(recipe),
        ...upgrade,
      ]);
  }
}

/** The containers among the drop tables: gifts and treat bags, which are opened, not killed. */
const CONTAINERS: ReadonlySet<string> = new Set([
  'GREEN_GIFT',
  'RED_GIFT',
  'WHITE_GIFT',
  'PARTY_GIFT',
  'SEAL_TREAT_BAG',
]);
/** A Master Mode drop table's name, such as `Bonzo (Master Mode)` or `Undead (Master)`. */
const MASTER_TABLE = /\(Master( Mode)?\)$/;
/** A slayer boss's mob id, such as `REVENANT_HORROR_3_BOSS`. */
const SLAYER_BOSS = /_\d_BOSS$/;
/** A slayer-quest miniboss's lore, such as "… Revenant Horror Tier III+ Quest …". */
const SLAYER_MINIBOSS = /Miniboss.*Quest/i;

type DropWay = WayOf<
  | 'mobDrops'
  | 'slayers'
  | 'dungeons'
  | 'glaciteMineshafts'
  | 'treeGifts'
  | 'openingContainers'
>;

/**
 * Places one drop source in the taxonomy by the first rule it matches.
 *
 * @remarks
 * The rules read the drop, its mob's lore and the mob's other drop tables:
 * 1. Dungeons: a `Chest Price:` note, which marks floor-boss chest loot whose odds are
 *    per chest roll, mob lore with a `Health (MM)` line, or a Master Mode table.
 * 2. Slayers: a slayer boss's mob id, or a slayer-quest miniboss's lore.
 * 3. Glacite Mineshafts: a requirement naming them, as the corpses' does.
 * 4. Tree gifts: a tree gift, earned by cutting a tree down.
 * 5. Opening containers: a gift or treat bag.
 * 6. Mob drops: everything else.
 *
 * Lore is prose NEU editors write by hand, so a new dungeon mob without a Master Mode
 * line falls back to Mob drops; the committed-snapshot test names mobs to catch that.
 * The drop's mob kind and requirement lines tag it with the events and perks that gate
 * it.
 */
function dropWay(
  catalog: ItemCatalog,
  source: DeepReadonly<DropSource>,
): DropWay {
  const { mob, notes, mobRequirements } = source;
  const lore = catalog.item(mob.itemId)?.lore.join(' ') ?? '';
  const tags = dropTagsOf(source, catalog.summaryOf(mob.itemId)?.mobKind);
  if (
    notes.some((note) => note.startsWith('Chest Price:')) ||
    lore.includes('Health (MM)') ||
    catalog
      .dropsOf(mob.itemId)
      .some((table) => MASTER_TABLE.test(table.mob.displayName))
  )
    return obtain('activities', 'dungeons', source, tags);
  if (SLAYER_BOSS.test(mob.itemId) || SLAYER_MINIBOSS.test(lore))
    return obtain('activities', 'slayers', source, tags);
  if (mobRequirements.some((line) => line.includes('Glacite Mineshafts')))
    return obtain('activities', 'glaciteMineshafts', source, tags);
  if (mobRequirements.some((line) => line.startsWith('Tree Gifts are bundles')))
    return obtain('activities', 'treeGifts', source, tags);
  if (CONTAINERS.has(mob.itemId))
    return obtain('openAndBreakDown', 'openingContainers', source, tags);
  return obtain('activities', 'mobDrops', source, tags);
}

/**
 * A shard's Hunting ways: each set method its hunted drop tables name, once per mob, best
 * odds first and tagged as the drop would be; then, naming no mob, each Attribute Menu line
 * and each other note of those tables that no earlier way states, in that order.
 */
function huntingWays(
  catalog: ItemCatalog,
  hunted: readonly {
    readonly source: DeepReadonly<DropSource>;
    readonly hunts: readonly Hunt[];
  }[],
  lines: readonly string[],
): WayOf<'hunting'>[] {
  const stated = new Set<string>();
  /** Whether a key is new, remembering it. */
  const isNew = (key: string) => {
    if (stated.has(key)) return false;
    stated.add(key);
    return true;
  };
  const fromMobs = hunted.flatMap(({ source, hunts }) =>
    hunts
      .filter(
        (hunt) =>
          hunt.kind !== 'other' &&
          isNew(JSON.stringify([hunt, source.mob.itemId])),
      )
      .map((hunt) =>
        obtain(
          'activities',
          'hunting',
          { hunt, mob: source.mob },
          dropTagsOf(source, catalog.summaryOf(source.mob.itemId)?.mobKind),
        ),
      ),
  );
  for (const way of fromMobs) stated.add(JSON.stringify(way.record.hunt));
  const rest = [
    ...lines.map((line) => huntOf(line)),
    ...hunted.flatMap(({ hunts }) =>
      hunts.filter((hunt) => hunt.kind === 'other'),
    ),
  ];
  return [
    ...fromMobs,
    ...rest
      .filter((hunt) => isNew(JSON.stringify(hunt)))
      .map((hunt) => obtain('activities', 'hunting', { hunt })),
  ];
}

/** Orders activities as the taxonomy lists them. */
const byActivity = (
  a: WayOf<MethodOf<'activities'>>,
  b: WayOf<MethodOf<'activities'>>,
) =>
  OBTAIN_GROUPS.activities.indexOf(a.method) -
  OBTAIN_GROUPS.activities.indexOf(b.method);

/**
 * Sorts an item's records into the taxonomy.
 *
 * @remarks
 * Craft, forge and Kat recipes go to their stations, and NPC offers and trades to Buy, in
 * snapshot order. Each drop source goes to the activity its mob belongs to, or to Opening
 * containers, best odds first by {@link sortDropSources} within each, except a shard's drop
 * table that is a hunt (see {@link huntsOfDrop}). A collection item gets one Gathering way
 * holding its collection, first among its activities. A shard gets its Hunting ways (see
 * {@link huntingWays}), and one Shard fusion way when it has fusing lines or any origin pair.
 *
 * @param catalog - The item catalog.
 * @param id - The item's id.
 * @returns Its ways. An unknown id answers every list empty, as an item without ways does,
 * so a caller tells the two apart by looking the item up.
 */
export function itemWays(catalog: ItemCatalog, id: string): ItemWays {
  const recipeWays = catalog
    .recipesFor(id)
    .map((recipe) => recipeWay(catalog, recipe));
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

  const sources = sortDropSources(catalog.dropSourcesFor(id)).map((source) => ({
    source,
    hunts: huntsOfDrop(catalog, source),
  }));
  const dropWays = sources
    .filter(({ hunts }) => hunts.length === 0)
    .map(({ source }) => dropWay(catalog, source));
  const collection = catalog.collectionOf(id);

  return {
    obtain: {
      activities: [
        ...dropWays.filter((way) => way.group === 'activities'),
        ...(collection ? [obtain('activities', 'gathering', collection)] : []),
        ...huntingWays(
          catalog,
          sources.filter(({ hunts }) => hunts.length > 0),
          huntingLines,
        ),
      ].toSorted(byActivity),
      buy: at('npcShopsAndTrades'),
      openAndBreakDown: dropWays.filter(
        (way) => way.group === 'openAndBreakDown',
      ),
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

/**
 * Flattens an answer into one list, for a caller that iterates every way, such as to
 * pick one or to ask whether an item has any.
 *
 * @param ways - An answer of {@link itemWays}.
 * @returns Every way in the answer's order, which is taxonomy order: Obtain by group,
 * then Make by station. It is empty exactly when the item has no way.
 */
export function listWays({ obtain, make }: ItemWays): readonly Way[] {
  // Every list, so a group or station added to the answer is listed without an edit here.
  return [...Object.values(obtain), ...Object.values(make)].flat();
}
