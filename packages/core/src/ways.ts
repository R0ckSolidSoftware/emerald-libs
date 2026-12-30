// The taxonomy of how an item comes to exist, and the query that sorts an item's records
// into it. Records keep their snapshot shapes; only their place is derived here, and a
// book's listed sources, which come from its lore.
import { Type } from 'typebox';
import type { Static, TSchema } from 'typebox';
import { groupBy } from './catalog.ts';
import type { DeepReadonly, ItemCatalog } from './catalog.ts';
import {
  DungeonChestLootSchema,
  KuudraChestLootSchema,
  sortChestLoot,
} from './chest-loot.ts';
import type { ChestLoot } from './chest-loot.ts';
import { CollectionSchema } from './collections.ts';
import { MinedBlockSchema } from './mined-blocks.ts';
import { SkillActionSchema } from './skill-actions.ts';
import type { SkillAction } from './skill-actions.ts';
import { sortDropSources } from './drops.ts';
import {
  dropGatesOf,
  EventTagSchema,
  huntGatesOf,
  listedGatesOf,
  mergeGates,
  offerGatesOf,
} from './gates.ts';
import type { EventTag } from './gates.ts';
import { bookName, earlierTierInputOf } from './family.ts';
import type { FusionPair } from './fusion.ts';
import {
  HUNT_LINE_SOURCES,
  HuntSchema,
  huntOf,
  huntsOfDrop,
} from './hunting.ts';
import type { ChestPlace, Hunt } from './hunting.ts';
import { SafariSchema, safariOf } from './safari.ts';
import {
  AnvilRecipeSchema,
  BrewRecipeSchema,
  CraftRecipeSchema,
  DropSourceSchema,
  ForgeRecipeSchema,
  IdSchema,
  ImmutableArray,
  KatRecipeSchema,
  NpcRecipeSchema,
  TradeRecipeSchema,
} from './model.ts';
import type { AnvilRecipe, DropSource, Recipe } from './model.ts';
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
    'critterSafari',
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

/**
 * Make's stations, in taxonomy order. Each makes a new catalog id, but for the Enchantment
 * Table, whose enchantments a book's lore lists among its sources (see {@link givesItem}).
 */
export const MAKE_STATIONS = [
  'crafting',
  'forging',
  'kat',
  'shardFusion',
  'enchantmentTable',
  'anvil',
  'brewing',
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
 * demand. A station that can fail, such as rune fusion, is not, nor is the Enchantment
 * Table, which makes no item (see {@link givesItem}).
 */
export const PLANNABLE: Readonly<Record<MakeStation, boolean>> = {
  crafting: true,
  forging: true,
  kat: true,
  shardFusion: true,
  enchantmentTable: false,
  anvil: true,
  brewing: true,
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
  | 'chest'
  | 'collection'
  | 'block'
  | 'skillAction'
  | 'hunt'
  | 'safari'
  | 'fusion'
  | 'listed';

/**
 * A way under Obtain, holding one record of a method its method schema takes. Nothing ties
 * the schema to `group`, so arms are built through {@link obtainWay} or {@link listedArm},
 * which do.
 */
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

/** A listed source under Obtain, its method any of the group's `methods`. */
const listedArm = <
  Group extends ObtainGroup,
  Methods extends readonly MethodOf<Group>[],
>(
  group: Group,
  methods: Methods,
) => obtainArm(group, Type.Enum(methods), 'listed', ListedSourceSchema);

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

/** A shard as a way states it: its id and the amount the machine takes. */
const shardInput = ({ id, inputAmount }: ShardRecord): ShardInput => ({
  id,
  amount: inputAmount,
});

/** A fusion pair as a way states it: each shard's id and the amount the machine takes. */
const shardPair = ({ origin, partner }: FusionPair): ShardPair => [
  shardInput(origin),
  shardInput(partner),
];

/** A skill action of breaking the item's block: the only action that is a Gathering way. */
const BlockBreakSchema = Type.Object(
  { ...SkillActionSchema.properties, action: Type.Literal('BREAK_BLOCK') },
  { additionalProperties: false },
);
type BlockBreak = Static<typeof BlockBreakSchema>;

const ActivityWaySchema = Type.Union([
  obtainWay('activities', 'slayers', 'drop', DropSourceSchema),
  obtainWay('activities', 'dungeons', 'drop', DropSourceSchema),
  // A row of a reward chest's loot table.
  obtainWay('activities', 'dungeons', 'chest', DungeonChestLootSchema),
  obtainWay('activities', 'kuudra', 'chest', KuudraChestLootSchema),
  obtainWay('activities', 'glaciteMineshafts', 'drop', DropSourceSchema),
  obtainWay('activities', 'treeGifts', 'drop', DropSourceSchema),
  // A collection item gathered by hand in its skill, any skill but Combat.
  obtainWay('activities', 'gathering', 'collection', CollectionSchema),
  // A mined block that drops an item no collection counts.
  obtainWay('activities', 'gathering', 'block', MinedBlockSchema),
  // The block an aggregate collection's member is broken from, for the skill XP it earns.
  obtainWay('activities', 'gathering', 'skillAction', BlockBreakSchema),
  obtainWay('activities', 'mobDrops', 'drop', DropSourceSchema),
  // A listed source, at any activity `LISTED_METHODS` names.
  listedArm('activities', LISTED_METHODS.obtain.activities),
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
  // One way to get a shard in the Critter Safari, read from its Attribute Menu line.
  obtainWay('activities', 'critterSafari', 'safari', SafariSchema),
]);
const OfferWaySchema = obtainWay(
  'buy',
  'npcShopsAndTrades',
  'recipe',
  Type.Union([NpcRecipeSchema, TradeRecipeSchema]),
);
const BuyWaySchema = Type.Union([
  OfferWaySchema,
  listedArm('buy', LISTED_METHODS.obtain.buy),
]);
const OpenWaySchema = obtainWay(
  'openAndBreakDown',
  'openingContainers',
  'drop',
  DropSourceSchema,
);
const CraftRecipeWaySchema = makeWay('crafting', 'recipe', CraftRecipeSchema);
const CraftingWaySchema = Type.Union([
  CraftRecipeWaySchema,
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
const AnvilWaySchema = makeWay('anvil', 'recipe', AnvilRecipeSchema);
const BrewingWaySchema = makeWay('brewing', 'recipe', BrewRecipeSchema);

/**
 * One way to get an item: its place in the taxonomy, what its record is, the record it
 * comes from, unchanged, and its tags. `method` names the place, so a way in a list still
 * says where it belongs. `evidence` names what the record is, so narrowing on it gives the
 * record's type; one method can hold several kinds, such as a drop and a listed source
 * under Dungeons. A `recipe` way's record tells a craft, forge, Kat upgrade, Anvil
 * combination, brew, NPC offer and trade apart by its own `kind`. A record is the catalog's own,
 * shared with every caller, so the type is read-only. Only a listed source is built from the
 * lore.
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
  AnvilWaySchema,
  BrewingWaySchema,
]);
export type Way = DeepReadonly<Static<typeof WaySchema>>;
type WayOf<Kind extends WayEvidence> = Extract<Way, { evidence: Kind }>;

/**
 * Whether a way gives the item itself. The Enchantment Table doesn't: it takes no plain
 * book and only puts the enchantment on gear, so its row says where the enchantment comes
 * from, not the book. An item is obtainable when some way of it passes this.
 */
export const givesItem = (way: Way): boolean =>
  way.method !== 'enchantmentTable';

/** A way holding a listed source. */
export type ListedWay = WayOf<'listed'>;

/**
 * The ways a plan step takes: a recipe way, whose record is a craft, forge, Kat upgrade,
 * Anvil combination, brew, NPC offer or trade, or a shard's Shard fusion way. The planner builds
 * no other.
 */
export const StepWaySchema = Type.Union([
  OfferWaySchema,
  CraftRecipeWaySchema,
  ForgingWaySchema,
  KatWaySchema,
  AnvilWaySchema,
  BrewingWaySchema,
  ShardFusionWaySchema,
]);
export type StepWay = DeepReadonly<Static<typeof StepWaySchema>>;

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
    case 'anvil':
      return make('anvil', 'recipe', recipe, upgrade);
    case 'brew':
      return make('brewing', 'recipe', recipe, upgrade);
    case 'npc':
    case 'trade':
      return obtain('buy', 'npcShopsAndTrades', 'recipe', recipe, [
        ...offerGatesOf(recipe),
        ...upgrade,
      ]);
  }
}

/**
 * Whether an Anvil has a book to start from: the level below has a way that gives it, down
 * any number of combinations. A chain that starts from no book leads nowhere.
 */
const hasBookBelow = (
  catalog: ItemCatalog,
  { costs }: DeepReadonly<AnvilRecipe>,
): boolean => costs.every(({ id }) => itemWays(catalog, id).some(givesItem));

/** Places a row of a reward chest's loot table under what ends at the chest. */
function chestWay(row: DeepReadonly<ChestLoot>): WayOf<'chest'> {
  switch (row.kind) {
    case 'dungeon':
      return obtain('activities', 'dungeons', 'chest', row);
    case 'kuudra':
      return obtain('activities', 'kuudra', 'chest', row);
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
/** A slayer boss's mob id, such as `REVENANT_HORROR_3_BOSS`. */
const SLAYER_BOSS = /_\d_BOSS$/;

type DropWay = WayOf<'drop'>;

/** Whether NEU's drop is loot of a floor boss's chest, which its `Chest Price:` note says. */
export const isChestDrop = ({ notes }: DeepReadonly<DropSource>): boolean =>
  notes.some((note) => note.startsWith('Chest Price:'));

/**
 * Places one drop source in the taxonomy by the first rule it matches.
 *
 * @remarks
 * The rules read the drop, its mob variant's island, and its mob's summary and lore (those
 * of the mob's own item record):
 * 1. Dungeons: chest loot ({@link isChestDrop}), whose odds are per chest roll, not per
 *    kill, or a variant on the `dungeon` island, matched by id.
 * 2. Slayers: a slayer boss's mob id, such as `REVENANT_HORROR_3_BOSS`, or a slayer-quest
 *    miniboss: a mob of kind Miniboss whose lore mentions a Quest, as in "while
 *    fulfilling a Revenant Horror Tier V Quest".
 * 3. Glacite Mineshafts: a requirement naming them, as the corpses' does.
 * 4. Tree gifts: a requirement starting "Tree Gifts are bundles". A tree gift is earned by
 *    cutting a tree down, not by opening an item, and has its own loot table.
 * 5. Opening containers: a gift or treat bag.
 * 6. Mob drops: everything else.
 *
 * The island is NEU's `panorama`, the backdrop it shows the mob on, which editors set by
 * hand, so a new dungeon mob without it falls back to Mob drops; the committed-snapshot
 * test names mobs to catch that. The rules miss mobs whose records don't name their
 * place, such as the five mineshaft mobs. The drop's mob types and requirement lines tag
 * it with the events and perks that gate it.
 */
function dropWay(
  catalog: ItemCatalog,
  source: DeepReadonly<DropSource>,
): DropWay {
  const { mob, mobRequirements } = source;
  const summary = catalog.summaryOf(mob.itemId);
  const tags = dropGatesOf(source, summary?.mobTypes);
  if (isChestDrop(source) || mob.islandId === 'dungeon') {
    return obtain('activities', 'dungeons', 'drop', source, tags);
  }
  if (
    SLAYER_BOSS.test(mob.itemId) ||
    (summary?.mobKind === 'Miniboss' &&
      catalog.item(mob.itemId)?.lore.some((line) => line.includes('Quest')))
  ) {
    return obtain('activities', 'slayers', 'drop', source, tags);
  }
  if (mobRequirements.some((line) => line.includes('Glacite Mineshafts'))) {
    return obtain('activities', 'glaciteMineshafts', 'drop', source, tags);
  }
  if (
    mobRequirements.some((line) => line.startsWith('Tree Gifts are bundles'))
  ) {
    return obtain('activities', 'treeGifts', 'drop', source, tags);
  }
  if (CONTAINERS.has(mob.itemId)) {
    return obtain(
      'openAndBreakDown',
      'openingContainers',
      'drop',
      source,
      tags,
    );
  }
  return obtain('activities', 'mobDrops', 'drop', source, tags);
}

/**
 * Whether an item has a drop from, or an NPC offer by, one of `ids`: a way that already
 * states a source naming them.
 */
const hasWayFrom = (
  catalog: ItemCatalog,
  id: string,
  ids: readonly string[],
): boolean =>
  catalog.dropSourcesFor(id).some(({ mob }) => ids.includes(mob.itemId)) ||
  catalog
    .recipesFor(id)
    .some((recipe) => recipe.kind === 'npc' && ids.includes(recipe.seller.id));

/** Whether a reward chest of a place holds an item. */
const isInChestOf = (
  catalog: ItemCatalog,
  id: string,
  place: ChestPlace,
): boolean =>
  catalog
    .chestLootFor(id)
    .some((row) =>
      place.kind === 'dungeon'
        ? row.kind === 'dungeon' &&
          row.floor === place.floor &&
          row.masterMode === place.masterMode
        : row.kind === 'kuudra',
    );

/**
 * A shard's Hunting ways: each set method its hunted drop tables name, once per mob, best
 * odds first and tagged as the drop would be; then, naming no mob, each Attribute Menu line
 * and each other note of those tables that no earlier way states, in that order, tagged by
 * {@link huntGatesOf}. An `other` line in {@link HUNT_LINE_SOURCES} makes no way when it is
 * `stated` and the item's drops or offers state it, or `chests` and the reward chests of each
 * place it names hold the item, and stays as written otherwise; a `listed` line makes instead
 * each of its listed ways they don't state.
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
): (WayOf<'hunt'> | ListedWay)[] {
  const mobTwins = groupBy(
    hunted.flatMap(({ source, hunts }) =>
      hunts
        .filter((hunt) => hunt.kind !== 'other')
        .map((hunt) => ({
          hunt,
          mob: source.mob,
          tags: dropGatesOf(
            source,
            catalog.summaryOf(source.mob.itemId)?.mobTypes,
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
      .flatMap(([, twins]): (WayOf<'hunt'> | ListedWay)[] => {
        const [{ hunt }] = twins;
        const tags = mergeGates(...twins.map((twin) => twin.tags));
        const asWritten = obtain(
          'activities',
          'hunting',
          'hunt',
          { hunt },
          tags,
        );
        const named =
          hunt.kind === 'other' ? HUNT_LINE_SOURCES.get(hunt.text) : undefined;
        if (!named) {
          return [asWritten];
        }
        if (named.kind === 'stated') {
          return hasWayFrom(catalog, id, named.ids) ? [] : [asWritten];
        }
        if (named.kind === 'chests') {
          return named.places.every((place) => isInChestOf(catalog, id, place))
            ? []
            : [asWritten];
        }
        return named.ways
          .filter((way) => !hasWayFrom(catalog, id, way.ids))
          .map((way) => listedWay(way.method, way.name, tags));
      }),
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
  if (isListedIn(LISTED_METHODS.obtain.activities, method)) {
    return obtain('activities', method, 'listed', record, tags);
  }
  if (isListedIn(LISTED_METHODS.obtain.buy, method)) {
    return obtain('buy', method, 'listed', record, tags);
  }
  return make(method, 'listed', record);
}

/**
 * The ways a book's lore names, in lore order: one per source line covering its level,
 * gated by {@link listedGatesOf}. A line makes no way when:
 *
 * - its source is an upgrade item;
 * - the book has a drop from a mob its row names, or an offer by an NPC it names;
 * - its row is Make › Crafting and the book has any craft;
 * - its row is Dungeons or Kuudra and the loot table of a reward chest there holds the book.
 *
 * Any other item has none.
 */
function listedWays(catalog: ItemCatalog, id: string): readonly ListedWay[] {
  const item = catalog.item(id);
  const book = item && bookName(item);
  if (!book) {
    return [];
  }
  const crafted = catalog
    .recipesFor(id)
    .some((recipe) => recipe.kind === 'craft');
  const looted = new Set<ListedMethod>(
    catalog.chestLootFor(id).map((row) => chestWay(row).method),
  );
  return sourceLinesOf(item.lore).flatMap(({ name, from, to }) => {
    const place = SOURCE_PLACES.get(name);
    if (place?.kind !== 'way' || book.order < from || book.order > to) {
      return [];
    }
    const { method, ids } = place;
    if (
      hasWayFrom(catalog, id, ids) ||
      (method === 'crafting' && crafted) ||
      looted.has(method)
    ) {
      return [];
    }
    const gates = listedGatesOf(
      place,
      (named) => catalog.summaryOf(named)?.mobTypes,
    );
    return [listedWay(method, name, gates)];
  });
}

/** Every method, in taxonomy order: Obtain's by group, then Make's stations. */
const TAXONOMY_ORDER: readonly Way['method'][] = [
  ...Object.values(OBTAIN_GROUPS).flat(),
  ...MAKE_STATIONS,
];

/** The lore line, as the snapshot stores it, that marks an item some collection counts. */
const COLLECTION_ITEM_LINE = 'Collection Item';

const isBlockBreak = (
  action: DeepReadonly<SkillAction>,
): action is DeepReadonly<BlockBreak> => action.action === 'BREAK_BLOCK';

/**
 * An item's Gathering ways, as {@link itemWays} states the rule: its collection, unless it
 * is Combat's; else each mined block that drops it; else, for an item whose lore says it
 * is a collection item, each block-breaking skill action it earns XP for.
 */
function gatheringWays(catalog: ItemCatalog, id: string): Way[] {
  const collection = catalog.collectionOf(id);
  if (collection !== undefined) {
    if (collection.skill === 'COMBAT') {
      return [];
    }
    return [obtain('activities', 'gathering', 'collection', collection)];
  }
  const blocks = catalog.minedBlocksOf(id);
  if (blocks.length > 0) {
    return blocks.map((block) =>
      obtain('activities', 'gathering', 'block', block),
    );
  }
  if (!catalog.item(id)?.lore.includes(COLLECTION_ITEM_LINE)) {
    return [];
  }
  return catalog
    .skillActionsOf(id)
    .filter(isBlockBreak)
    .map((action) => obtain('activities', 'gathering', 'skillAction', action));
}

/**
 * Whether an item has a Gathering way from its records, by the rule of {@link itemWays}: a
 * collection outside Combat, a mined block, or a block-breaking skill action. A listed
 * source under Gathering doesn't count. The planner keeps such an item as a material.
 *
 * @param catalog - The item catalog.
 * @param id - The item's id.
 */
export const isGathered = (catalog: ItemCatalog, id: string): boolean =>
  gatheringWays(catalog, id).length > 0;

/**
 * Sorts an item's records into the taxonomy.
 *
 * @remarks
 * Craft, forge, Kat, Anvil and brew recipes go to their stations, and NPC offers and trades to
 * Buy, in snapshot order, except an Anvil recipe whose book below nothing gives (see
 * {@link givesItem}). Each drop source goes to the activity its mob belongs to, or to Opening
 * containers, by the rules of {@link dropWay}, best odds first by {@link sortDropSources}
 * within each, except a shard's drop table that is a hunt (see {@link huntsOfDrop}). Each
 * row of a reward chest's loot table that holds the item is a Dungeons or Kuudra way, before
 * its drops there, by {@link sortChestLoot}. The Catacombs' rows replace NEU's chest drops, a
 * lossy subset of them, which are ways only for an item without such rows. A
 * collection item gets one Gathering way holding its collection, unless the collection is
 * Combat's: its items come from killing mobs, so their drops are their ways. An item no
 * collection counts gets one Gathering way per mined block that drops it, in snapshot
 * order; a collection item gets none, so its collection stays its only Gathering way. An
 * item that no collection counts and no mined block drops, but whose lore has the line
 * `Collection Item`, is a member of an aggregate collection, such as Hypixel's one
 * Mushroom collection for both colours: it gets one Gathering way per `BREAK_BLOCK` skill
 * action it earns XP for, in snapshot order. That action names the block broken, not the
 * item gained, so it is no evidence without the lore line. A shard gets one Critter Safari
 * way per Attribute Menu line {@link safariOf} reads, in menu order, its Hunting ways from
 * its other lines (see {@link huntingWays}), without a line one of its drops has as a note,
 * and one Shard fusion way when it has fusing lines or any origin pair. A book's listed sources (see
 * {@link listedWays}), and a shard's from its hunting lines, follow the structured ways of
 * their method.
 *
 * @param catalog - The item catalog.
 * @param id - The item's id.
 * @returns Its ways, a book's Enchantment Table row included, which {@link givesItem} tells
 * apart, in taxonomy order: Obtain by group, then Make by station, each by its
 * methods' order in {@link OBTAIN_GROUPS} and {@link MAKE_STATIONS}. An unknown id answers
 * an empty list, as an item without ways does, so a caller tells the two apart by looking
 * the item up.
 */
export function itemWays(catalog: ItemCatalog, id: string): readonly Way[] {
  const origins = catalog.shardOf(id);
  const fuses =
    origins !== undefined &&
    (origins.shard.fusingLines.length > 0 ||
      origins.idOrigins.length > 0 ||
      origins.chameleonOrigins.length > 0);
  const sources = sortDropSources(catalog.dropSourcesFor(id)).map((source) => ({
    source,
    hunts: huntsOfDrop(catalog, source),
  }));
  const menu = (origins?.shard.huntingLines ?? []).map((line) => ({
    line,
    safari: safariOf(line),
  }));
  const chests = sortChestLoot(catalog.chestLootFor(id)).map(chestWay);
  const inDungeon = chests.some((way) => way.method === 'dungeons');
  const drops = sources.filter(
    ({ source, hunts }) =>
      hunts.length === 0 && !(inDungeon && isChestDrop(source)),
  );
  const dropNotes = new Set(drops.flatMap(({ source }) => source.notes));

  // The sort is stable, so the ways of one method keep the order they are listed in here.
  const ways: readonly Way[] = [
    ...chests,
    ...drops.map(({ source }) => dropWay(catalog, source)),
    ...gatheringWays(catalog, id),
    ...huntingWays(
      catalog,
      id,
      sources.filter(({ hunts }) => hunts.length > 0),
      menu.flatMap(({ line, safari }) =>
        safari || dropNotes.has(line) ? [] : [line],
      ),
    ),
    ...menu.flatMap(({ safari }) =>
      safari ? [obtain('activities', 'critterSafari', 'safari', safari)] : [],
    ),
    ...catalog
      .recipesFor(id)
      .filter(
        (recipe) => recipe.kind !== 'anvil' || hasBookBelow(catalog, recipe),
      )
      .map((recipe) => recipeWay(catalog, recipe)),
    ...listedWays(catalog, id),
    ...(fuses
      ? [
          make('shardFusion', 'fusion', {
            fusingLines: origins.shard.fusingLines,
            idOrigins: origins.idOrigins.map(shardPair),
            chameleonOrigins: origins.chameleonOrigins.map(shardPair),
          }),
        ]
      : []),
  ];
  return ways.toSorted(
    (a, b) =>
      TAXONOMY_ORDER.indexOf(a.method) - TAXONOMY_ORDER.indexOf(b.method),
  );
}
