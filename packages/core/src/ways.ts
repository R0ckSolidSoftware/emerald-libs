// The taxonomy of how an item comes to exist, and the query that sorts an item's records
// into it. Records keep their snapshot shapes; only their place is derived here, and a
// book's listed sources, which come from its lore.
import { Type, type Static, type TSchema } from 'typebox';
import { groupBy, type DeepReadonly, type ItemCatalog } from './catalog.ts';
import { CollectionSchema } from './collections.ts';
import { sortDropSources } from './drops.ts';
import {
  dropGatesOf,
  EventTagSchema,
  huntGatesOf,
  listedGatesOf,
  mergeGates,
  offerGatesOf,
  type EventTag,
} from './gates.ts';
import { bookName, earlierTierInputOf } from './family.ts';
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
    'gathering',
    'mobDrops',
    'slayers',
    'dungeons',
    'kuudra',
    'crystalNucleus',
    'glaciteMineshafts',
    'fossilExcavator',
    'treeGifts',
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
 * The methods a book's listed source can land under: Obtain's by group, then Make's
 * stations. Each Obtain group's methods share one way schema, so adding a method to a
 * group that has some needs no new schema or constructor case.
 *
 * @remarks
 * The `satisfies` check fails to compile when a method sits in a group it does not belong
 * to. `SOURCE_PLACES` in `sources.ts` gives each source name one of these methods.
 */
export const LISTED_METHODS = {
  obtain: {
    activities: [
      'gathering',
      'mobDrops',
      'slayers',
      'dungeons',
      'kuudra',
      'crystalNucleus',
      'glaciteMineshafts',
      'fossilExcavator',
      'treeGifts',
      'gardenVisitors',
      'experimentationTable',
      'contests',
      'miningEvents',
    ],
    buy: ['bazaarAndAuctionHouse', 'npcShopsAndTrades', 'darkAuction'],
  },
  make: ['crafting', 'enchantmentTable'],
} as const satisfies {
  readonly obtain: {
    readonly [Group in ObtainGroup]?: readonly MethodOf<Group>[];
  };
  readonly make: readonly MakeStation[];
};
type ListedGroup = keyof typeof LISTED_METHODS.obtain;
/** The methods a listed source can land under. */
export type ListedMethod =
  | (typeof LISTED_METHODS.obtain)[ListedGroup][number]
  | (typeof LISTED_METHODS.make)[number];

/** Whether a listed method is one of `methods`, such as one Obtain group's. */
const isListedIn = <Method extends ListedMethod>(
  methods: readonly Method[],
  method: ListedMethod,
): method is Method => (methods as readonly ListedMethod[]).includes(method);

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

/**
 * Whether a tag gates its way. Every kind has a case and there is no default, so a new tag
 * kind fails to compile until it is judged here.
 */
export function isGate(tag: ObtainTag): tag is EventTag {
  switch (tag.kind) {
    case 'when':
    case 'mayorPerk':
      return true;
    case 'upgrade':
      return false;
  }
}

/** Whether a way is always open: no tag gates it. The planner and its tests judge ways by it. */
export const isOpen = (way: Way): boolean => !way.tags.some(isGate);

/** What a way's record is (see {@link WaySchema}). */
export type WayEvidence =
  | 'recipe'
  | 'drop'
  | 'collection'
  | 'hunt'
  | 'fusion'
  | 'listed';

/** A way under Obtain, holding one record of a method its method schema takes. */
const obtainArm = <
  Group extends ObtainGroup,
  MethodSchema extends TSchema,
  Kind extends WayEvidence,
  RecordSchema extends TSchema,
>(
  group: Group,
  method: MethodSchema,
  evidence: Kind,
  record: RecordSchema,
) =>
  Type.Object(
    {
      branch: Type.Literal('obtain'),
      group: Type.Literal(group),
      method,
      evidence: Type.Literal(evidence),
      record,
      tags: ImmutableArray(ObtainTagSchema),
    },
    { additionalProperties: false },
  );

/** A way under Obtain, holding one record of its method, of the kind its evidence names. */
const obtainWay = <
  Group extends ObtainGroup,
  Method extends MethodOf<Group>,
  Kind extends WayEvidence,
  RecordSchema extends TSchema,
>(
  group: Group,
  method: Method,
  evidence: Kind,
  record: RecordSchema,
) => obtainArm(group, Type.Literal(method), evidence, record);

/** A way under Make, holding one record of its station, of the kind its evidence names. */
const makeWay = <
  Station extends MakeStation,
  Kind extends WayEvidence,
  RecordSchema extends TSchema,
>(
  station: Station,
  evidence: Kind,
  record: RecordSchema,
) =>
  Type.Object(
    {
      branch: Type.Literal('make'),
      method: Type.Literal(station),
      evidence: Type.Literal(evidence),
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
  obtainWay('activities', 'slayers', 'drop', DropSourceSchema),
  obtainWay('activities', 'dungeons', 'drop', DropSourceSchema),
  obtainWay('activities', 'glaciteMineshafts', 'drop', DropSourceSchema),
  obtainWay('activities', 'treeGifts', 'drop', DropSourceSchema),
  // A collection item, gathered by hand in its skill.
  obtainWay('activities', 'gathering', 'collection', CollectionSchema),
  obtainWay('activities', 'mobDrops', 'drop', DropSourceSchema),
  // A listed source, at any activity `LISTED_METHODS` names.
  obtainArm(
    'activities',
    Type.Enum(LISTED_METHODS.obtain.activities),
    'listed',
    ListedSourceSchema,
  ),
  // One method of hunting a shard, and the mob it is hunted from when a drop table names one.
  obtainWay(
    'activities',
    'hunting',
    'hunt',
    Type.Object(
      { hunt: HuntSchema, mob: Type.Optional(DropSourceSchema.properties.mob) },
      { additionalProperties: false },
    ),
  ),
]);
const OfferWaySchema = obtainWay(
  'buy',
  'npcShopsAndTrades',
  'recipe',
  Type.Union([NpcRecipeSchema, TradeRecipeSchema]),
);
const BuyWaySchema = Type.Union([
  OfferWaySchema,
  obtainArm(
    'buy',
    Type.Enum(LISTED_METHODS.obtain.buy),
    'listed',
    ListedSourceSchema,
  ),
]);
const OpenWaySchema = obtainWay(
  'openAndBreakDown',
  'openingContainers',
  'drop',
  DropSourceSchema,
);
const CraftWaySchema = makeWay('crafting', 'recipe', CraftRecipeSchema);
const CraftingWaySchema = Type.Union([
  CraftWaySchema,
  // Make's listed sources keep one arm per station, among the station's ways.
  makeWay('crafting', 'listed', ListedSourceSchema),
]);
const ForgingWaySchema = makeWay('forging', 'recipe', ForgeRecipeSchema);
const KatWaySchema = makeWay('kat', 'recipe', KatRecipeSchema);
/**
 * A shard's fusion, as one fact about the item: the menu lines wording its Special
 * recipe, and the pairs whose ID fusion or Chameleon fusion makes it, kept apart. Both
 * lists put the highest-rarity origin first; the machine's three-output cap can hide
 * other pairs.
 */
const ShardFusionWaySchema = makeWay(
  'shardFusion',
  'fusion',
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
  'listed',
  ListedSourceSchema,
);

/**
 * One way to get an item: its place in the taxonomy, what its record is, the record it
 * comes from, unchanged, and its tags. `method` names the place, so a way lifted out of
 * {@link ItemWays} still says where it belongs. `evidence` names what the record is, so
 * narrowing on it gives the record's type; one method can hold several kinds, such as a
 * drop and a listed source under Dungeons. A `recipe` way's record tells a craft, forge,
 * Kat upgrade, NPC offer and trade apart by its own `kind`. A record is the catalog's own,
 * shared with every caller, so the type is read-only. Only a listed source is built from
 * the lore.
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
type WayOf<Kind extends WayEvidence> = Extract<Way, { evidence: Kind }>;

/** A way holding a listed source. */
export type ListedWay = WayOf<'listed'>;

/**
 * The ways a plan step takes: a recipe way, whose record is a craft, forge, Kat upgrade,
 * NPC offer or trade, or a shard's Shard fusion way. The planner builds no other.
 */
export const StepWaySchema = Type.Union([
  OfferWaySchema,
  CraftWaySchema,
  ForgingWaySchema,
  KatWaySchema,
  ShardFusionWaySchema,
]);
export type StepWay = DeepReadonly<Static<typeof StepWaySchema>>;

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
  Kind extends WayEvidence,
  Data,
>(
  group: Group,
  method: Method,
  evidence: Kind,
  record: Data,
  tags: readonly ObtainTag[] = [],
) => ({ branch: 'obtain' as const, group, method, evidence, record, tags });

const make = <Station extends MakeStation, Kind extends WayEvidence, Data>(
  method: Station,
  evidence: Kind,
  record: Data,
  tags: readonly MakeTag[] = [],
) => ({
  branch: 'make' as const,
  method,
  evidence,
  plannable: PLANNABLE[method],
  record,
  tags,
});

type RecipeWay = WayOf<'recipe'>;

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
      return make('crafting', 'recipe', recipe, upgrade);
    case 'forge':
      return make('forging', 'recipe', recipe, upgrade);
    case 'kat':
      return make('kat', 'recipe', recipe, upgrade);
    case 'npc':
    case 'trade':
      return obtain('buy', 'npcShopsAndTrades', 'recipe', recipe, [
        ...offerGatesOf(recipe),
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

type DropWay = WayOf<'drop'>;

/**
 * Places one drop source in the taxonomy by the first rule it matches.
 *
 * @remarks
 * The rules read the drop, its mob's lore (the lore of the mob's own item record) and the
 * mob's other drop tables:
 * 1. Dungeons: a `Chest Price:` note, mob lore with a `Health (MM)` line, or a mob with
 *    any Master Mode table. A `Chest Price:` note marks floor-boss chest loot, whose odds
 *    are per chest roll, not per kill, so it leaves Mob drops.
 * 2. Slayers: a slayer boss's mob id, or a slayer-quest miniboss's lore.
 * 3. Glacite Mineshafts: a requirement naming them, as the corpses' does.
 * 4. Tree gifts: a requirement starting "Tree Gifts are bundles". A tree gift is earned by
 *    cutting a tree down, not by opening an item, and has its own loot table.
 * 5. Opening containers: a gift or treat bag.
 * 6. Mob drops: everything else.
 *
 * Lore is prose NEU editors write by hand, so a new dungeon mob without a Master Mode
 * line falls back to Mob drops; the committed-snapshot test names mobs to catch that.
 * The rules miss mobs whose records don't name their place, such as `SNIPER_MONSTER` and
 * the five mineshaft mobs; NEU's `panorama` field would, but importing it is a snapshot
 * schema change. The drop's mob kind and requirement lines tag it with the events and
 * perks that gate it.
 */
function dropWay(
  catalog: ItemCatalog,
  source: DeepReadonly<DropSource>,
): DropWay {
  const { mob, notes, mobRequirements } = source;
  const lore = catalog.item(mob.itemId)?.lore.join(' ') ?? '';
  const tags = dropGatesOf(source, catalog.summaryOf(mob.itemId)?.mobKind);
  if (
    notes.some((note) => note.startsWith('Chest Price:')) ||
    lore.includes('Health (MM)') ||
    catalog
      .dropsOf(mob.itemId)
      .some((table) => MASTER_TABLE.test(table.mob.displayName))
  )
    return obtain('activities', 'dungeons', 'drop', source, tags);
  if (SLAYER_BOSS.test(mob.itemId) || SLAYER_MINIBOSS.test(lore))
    return obtain('activities', 'slayers', 'drop', source, tags);
  if (mobRequirements.some((line) => line.includes('Glacite Mineshafts')))
    return obtain('activities', 'glaciteMineshafts', 'drop', source, tags);
  if (mobRequirements.some((line) => line.startsWith('Tree Gifts are bundles')))
    return obtain('activities', 'treeGifts', 'drop', source, tags);
  if (CONTAINERS.has(mob.itemId))
    return obtain(
      'openAndBreakDown',
      'openingContainers',
      'drop',
      source,
      tags,
    );
  return obtain('activities', 'mobDrops', 'drop', source, tags);
}

/**
 * A shard's Hunting ways: each set method its hunted drop tables name, once per mob, best
 * odds first and tagged as the drop would be; then, naming no mob, each Attribute Menu line
 * and each other note of those tables that no earlier way states, in that order, tagged by
 * {@link huntGatesOf}.
 *
 * Twins, hunts that collapse into one way, keep the first one's place and union their
 * gates; a menu line or note that a mob way states gives its gates to every such mob way.
 * A twin lacking a gate comes from a narrower lookup, not from evidence the way is open.
 */
function huntingWays(
  catalog: ItemCatalog,
  id: string,
  hunted: readonly {
    readonly source: DeepReadonly<DropSource>;
    readonly hunts: readonly Hunt[];
  }[],
  lines: readonly string[],
): WayOf<'hunt'>[] {
  const mobTwins = groupBy(
    hunted.flatMap(({ source, hunts }) =>
      hunts
        .filter((hunt) => hunt.kind !== 'other')
        .map((hunt) => ({
          hunt,
          mob: source.mob,
          tags: dropGatesOf(
            source,
            catalog.summaryOf(source.mob.itemId)?.mobKind,
          ),
        })),
    ),
    ({ hunt, mob }) => [JSON.stringify([hunt, mob.itemId])],
  );
  const otherTwins = groupBy(
    [
      ...lines.map((line) => ({
        hunt: huntOf(line),
        tags: huntGatesOf(id, line),
      })),
      ...hunted.flatMap(({ hunts }) =>
        hunts
          .filter((hunt) => hunt.kind === 'other')
          .map((hunt) => ({ hunt, tags: huntGatesOf(id) })),
      ),
    ],
    ({ hunt }) => [JSON.stringify(hunt)],
  );
  const fromMobs = [...mobTwins.values()].map((twins) => {
    const [{ hunt, mob }] = twins;
    const dropped = otherTwins.get(JSON.stringify(hunt)) ?? [];
    return obtain(
      'activities',
      'hunting',
      'hunt',
      { hunt, mob },
      mergeGates(...[...twins, ...dropped].map(({ tags }) => tags)),
    );
  });
  const stated = new Set(
    fromMobs.map((way) => JSON.stringify(way.record.hunt)),
  );
  return [
    ...fromMobs,
    ...[...otherTwins]
      .filter(([key]) => !stated.has(key))
      .map(([, twins]) =>
        obtain(
          'activities',
          'hunting',
          'hunt',
          { hunt: twins[0].hunt },
          mergeGates(...twins.map(({ tags }) => tags)),
        ),
      ),
  ];
}

/**
 * Places one listed source in the taxonomy, under the group `LISTED_METHODS` gives its
 * method. Each group has one branch, and what no Obtain group takes is a Make station, so
 * a new group fails to compile here until it has a branch. Only an Obtain way can be
 * gated, so a Make way takes no tags.
 */
function listedWay(
  method: ListedMethod,
  name: string,
  tags: readonly ObtainTag[],
): ListedWay {
  const record = { kind: 'listed', name } as const;
  if (isListedIn(LISTED_METHODS.obtain.activities, method))
    return obtain('activities', method, 'listed', record, tags);
  if (isListedIn(LISTED_METHODS.obtain.buy, method))
    return obtain('buy', method, 'listed', record, tags);
  return make(method, 'listed', record);
}

/**
 * The ways a book's lore names, in lore order: one per source line covering its level,
 * gated by {@link listedGatesOf}. A line makes no way when:
 *
 * - its source is an upgrade item;
 * - the book has a drop from a mob its row names, or an offer by an NPC it names;
 * - its row is Make › Crafting and the book has any craft.
 *
 * Any other item has none.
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
    const { method, ids } = place;
    const repeated =
      drops.some(({ mob }) => ids.includes(mob.itemId)) ||
      recipes.some((recipe) =>
        recipe.kind === 'craft'
          ? method === 'crafting'
          : recipe.kind === 'npc' && ids.includes(recipe.seller.id),
      );
    if (repeated) return [];
    const gates = listedGatesOf(
      place,
      (named) => catalog.summaryOf(named)?.mobKind,
    );
    return [listedWay(method, name, gates)];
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
 * containers, by the rules of {@link dropWay}, best odds first by {@link sortDropSources}
 * within each, except a shard's drop table that is a hunt (see {@link huntsOfDrop}). A
 * collection item gets one Gathering way holding its collection, first among its
 * activities. A shard gets its Hunting ways (see {@link huntingWays}), and one Shard fusion
 * way when it has fusing lines or any origin pair. A book's listed sources (see
 * {@link listedWays}) follow the structured ways of their method.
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
  const listed = listedWays(catalog, id);

  return {
    obtain: {
      activities: [
        ...dropWays.filter((way) => way.group === 'activities'),
        ...(collection
          ? [obtain('activities', 'gathering', 'collection', collection)]
          : []),
        ...huntingWays(
          catalog,
          id,
          sources.filter(({ hunts }) => hunts.length > 0),
          huntingLines,
        ),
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
            make('shardFusion', 'fusion', {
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
