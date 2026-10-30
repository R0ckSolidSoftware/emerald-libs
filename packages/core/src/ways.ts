// The taxonomy of how an item comes to exist, and the query that sorts an item's records
// into it. Records keep their snapshot shapes; only their place is derived here, and a
// book's listed sources, which come from its lore.
import { Type, type Static, type TSchema } from 'typebox';
import type { DeepReadonly, ItemCatalog } from './catalog.ts';
import { sortDropSources } from './drops.ts';
import {
  dropTagsOf,
  EventTagSchema,
  offerTagsOf,
  SELLER_TAGS,
} from './events.ts';
import { bookName, earlierTierInputOf } from './family.ts';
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
  type DropSource,
  type Recipe,
} from './model.ts';
import type { ShardRecord } from './shard.ts';
import { ListedSourceSchema, sourceLinesOf, SOURCE_PLACES } from './sources.ts';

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
    'kuudra',
    'crystalNucleus',
    'glaciteMineshafts',
    'fossilExcavator',
    'gathering',
    'hunting',
    'gardenVisitors',
    'experimentationTable',
    'contests',
    'miningEvents',
  ],
  buy: ['bazaarAndAuctionHouse', 'npcShopsAndTrades', 'darkAuction'],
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
  'enchantmentTable',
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
  enchantmentTable: true,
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
  obtainWay('activities', 'mobDrops', DropSourceSchema),
  obtainWay('activities', 'slayers', DropSourceSchema),
  obtainWay('activities', 'dungeons', DropSourceSchema),
  obtainWay('activities', 'glaciteMineshafts', DropSourceSchema),
  obtainWay('activities', 'gathering', DropSourceSchema),
  obtainWay('activities', 'mobDrops', ListedSourceSchema),
  obtainWay('activities', 'slayers', ListedSourceSchema),
  obtainWay('activities', 'dungeons', ListedSourceSchema),
  obtainWay('activities', 'glaciteMineshafts', ListedSourceSchema),
  obtainWay('activities', 'gathering', ListedSourceSchema),
  obtainWay('activities', 'kuudra', ListedSourceSchema),
  obtainWay('activities', 'crystalNucleus', ListedSourceSchema),
  obtainWay('activities', 'fossilExcavator', ListedSourceSchema),
  obtainWay('activities', 'gardenVisitors', ListedSourceSchema),
  obtainWay('activities', 'experimentationTable', ListedSourceSchema),
  obtainWay('activities', 'contests', ListedSourceSchema),
  obtainWay('activities', 'miningEvents', ListedSourceSchema),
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
const BuyWaySchema = Type.Union([
  obtainWay(
    'buy',
    'npcShopsAndTrades',
    Type.Union([NpcRecipeSchema, TradeRecipeSchema]),
  ),
  obtainWay('buy', 'bazaarAndAuctionHouse', ListedSourceSchema),
  obtainWay('buy', 'npcShopsAndTrades', ListedSourceSchema),
  obtainWay('buy', 'darkAuction', ListedSourceSchema),
]);
const OpenWaySchema = obtainWay(
  'openAndBreakDown',
  'openingContainers',
  DropSourceSchema,
);
const CraftingWaySchema = Type.Union([
  makeWay('crafting', CraftRecipeSchema),
  makeWay('crafting', ListedSourceSchema),
]);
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

const EnchantmentTableWaySchema = makeWay(
  'enchantmentTable',
  ListedSourceSchema,
);

/**
 * One way to get an item: its place in the taxonomy, the record it comes from, unchanged,
 * and its tags. `method` names the place, so narrowing on it gives the record's type once
 * {@link isListedWay} has set listed sources aside, and a way lifted out of
 * {@link ItemWays} still says where it belongs. A record is the catalog's own, shared with
 * every caller, so the type is read-only. Only a listed source is built from the lore.
 */
export const WaySchema = Type.Union([
  ActivityWaySchema,
  BuyWaySchema,
  OpenWaySchema,
  CraftingWaySchema,
  ForgingWaySchema,
  KatWaySchema,
  ShardFusionWaySchema,
  EnchantmentTableWaySchema,
]);
export type Way = DeepReadonly<Static<typeof WaySchema>>;
type WayOf<Method extends Way['method']> = Extract<Way, { method: Method }>;

/** A way holding a listed source. */
export type ListedWay = Extract<Way, { record: { kind: 'listed' } }>;
/** The methods a listed source can land under. */
export type ListedMethod = ListedWay['method'];

/**
 * Tells a listed source from the records its method otherwise holds. A false answer
 * narrows the way to those records.
 *
 * @param way - Any way.
 */
export const isListedWay = (way: Way): way is ListedWay =>
  'kind' in way.record && way.record.kind === 'listed';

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
        enchantmentTable: ImmutableArray(EnchantmentTableWaySchema),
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

type RecipeWay = Exclude<
  WayOf<'npcShopsAndTrades' | 'crafting' | 'forging' | 'kat'>,
  ListedWay
>;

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

type DropWay = Exclude<
  WayOf<
    | 'mobDrops'
    | 'slayers'
    | 'dungeons'
    | 'glaciteMineshafts'
    | 'gathering'
    | 'openingContainers'
  >,
  ListedWay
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
 * 4. Gathering: a tree gift, earned by cutting a tree down.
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
    return obtain('activities', 'gathering', source, tags);
  if (CONTAINERS.has(mob.itemId))
    return obtain('openAndBreakDown', 'openingContainers', source, tags);
  return obtain('activities', 'mobDrops', source, tags);
}

/**
 * Places one listed source in the taxonomy. Every method has a case, so a new one fails
 * to compile here until it has a place. Only an Obtain way can be gated, so a Make way
 * takes no tags.
 */
function listedWay(
  method: ListedMethod,
  name: string,
  tags: readonly ObtainTag[],
): ListedWay {
  const record = { kind: 'listed', name } as const;
  switch (method) {
    case 'mobDrops':
    case 'slayers':
    case 'dungeons':
    case 'glaciteMineshafts':
    case 'gathering':
    case 'kuudra':
    case 'crystalNucleus':
    case 'fossilExcavator':
    case 'gardenVisitors':
    case 'experimentationTable':
    case 'contests':
    case 'miningEvents':
      return obtain('activities', method, record, tags);
    case 'bazaarAndAuctionHouse':
    case 'npcShopsAndTrades':
    case 'darkAuction':
      return obtain('buy', method, record, tags);
    case 'crafting':
    case 'enchantmentTable':
      return make(method, record);
  }
}

/**
 * The ways a book's lore names, in lore order: its source lines covering its level, less
 * any an upgrade item fills or a structured way already states. Any other item has none.
 */
function listedWays(catalog: ItemCatalog, id: string): readonly ListedWay[] {
  const item = catalog.item(id);
  const book = item && bookName(item);
  if (!book) return [];
  const recipes = catalog.recipesFor(id);
  const drops = catalog.dropSourcesFor(id);
  return sourceLinesOf(item.lore).flatMap(({ name, from, to }) => {
    const place = SOURCE_PLACES.get(name);
    if (place?.kind !== 'way' || book.order < from || book.order > to)
      return [];
    const { method, ids, tags } = place;
    const repeated =
      drops.some(({ mob }) => ids.includes(mob.itemId)) ||
      recipes.some((recipe) =>
        recipe.kind === 'craft'
          ? method === 'crafting'
          : recipe.kind === 'npc' && ids.includes(recipe.seller.id),
      );
    if (repeated) return [];
    const gates = ids.flatMap((named) => SELLER_TAGS.get(named) ?? []);
    return [listedWay(method, name, [...tags, ...gates])];
  });
}

/** Orders ways as the taxonomy lists their group's methods. */
const byMethod =
  <Method extends Way['method']>(methods: readonly Method[]) =>
  (a: { method: Method }, b: { method: Method }) =>
    methods.indexOf(a.method) - methods.indexOf(b.method);

/**
 * Sorts an item's records into the taxonomy.
 *
 * @remarks
 * Craft, forge and Kat recipes go to their stations, and NPC offers and trades to Buy, in
 * snapshot order. Each drop source goes to the activity its mob belongs to, or to Opening
 * containers, best odds first by {@link sortDropSources} within each. A shard gets one
 * Hunting way when it has hunting lines, and one Shard fusion way when it has fusing
 * lines or any origin pair. Its shard drops stay where the drop rules put them. A book's
 * listed sources follow the structured ways of their method.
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

  const dropWays = sortDropSources(catalog.dropSourcesFor(id)).map((source) =>
    dropWay(catalog, source),
  );
  const listed = listedWays(catalog, id);

  return {
    obtain: {
      activities: [
        ...dropWays.filter((way) => way.group === 'activities'),
        ...(huntingLines.length > 0
          ? [obtain('activities', 'hunting', { huntingLines })]
          : []),
        ...listed.filter(
          (way) => way.branch === 'obtain' && way.group === 'activities',
        ),
      ].toSorted(byMethod(OBTAIN_GROUPS.activities)),
      buy: [
        ...at('npcShopsAndTrades'),
        ...listed.filter(
          (way) => way.branch === 'obtain' && way.group === 'buy',
        ),
      ].toSorted(byMethod(OBTAIN_GROUPS.buy)),
      openAndBreakDown: dropWays.filter(
        (way) => way.group === 'openAndBreakDown',
      ),
    },
    make: {
      crafting: [
        ...at('crafting'),
        ...listed.filter((way) => way.method === 'crafting'),
      ],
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
      enchantmentTable: listed.filter(
        (way) => way.method === 'enchantmentTable',
      ),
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
