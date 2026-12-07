// When an Obtain way is open: the named events and mayor perks that gate it, the hand-kept
// maps that gate ways with them, and the one rule that merges them. A listed source's own
// gates are in its table in `sources.ts`. Nothing here computes when an event next opens.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import type { DeepReadonly } from './catalog.ts';
import type { MobType } from './category.ts';
import type { Recipe } from './model.ts';

/** The SkyBlock months in calendar order; each has 31 days. */
export const SKYBLOCK_MONTHS = [
  'Early Spring',
  'Spring',
  'Late Spring',
  'Early Summer',
  'Summer',
  'Late Summer',
  'Early Autumn',
  'Autumn',
  'Late Autumn',
  'Early Winter',
  'Winter',
  'Late Winter',
] as const;

const SkyBlockDateSchema = Type.Object(
  {
    month: Type.Enum(SKYBLOCK_MONTHS),
    day: Type.Integer({ minimum: 1, maximum: 31 }),
  },
  { additionalProperties: false },
);

/**
 * When an event recurs, as a rule, never a computed next time:
 *
 * - `skyblockWindow`: from one SkyBlock date to another, both included, every year.
 * - `skyblockYearCycle`: the whole SkyBlock year, when `year % every == phase`.
 * - `realMonthly`: starts on a day of each real month at a time in an IANA time zone.
 *   It stores no length, which can differ from one month's event to the next.
 */
export const EventPeriodSchema = Type.Union([
  Type.Object(
    {
      kind: Type.Literal('skyblockWindow'),
      start: SkyBlockDateSchema,
      end: SkyBlockDateSchema,
    },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Literal('skyblockYearCycle'),
      every: Type.Integer({ minimum: 1 }),
      phase: Type.Integer({ minimum: 0 }),
    },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Literal('realMonthly'),
      day: Type.Integer({ minimum: 1, maximum: 31 }),
      time: Type.String({ pattern: '^[0-2][0-9]:[0-5][0-9]$' }),
      timeZone: Type.String({ minLength: 1 }),
    },
    { additionalProperties: false },
  ),
]);
export type EventPeriod = Static<typeof EventPeriodSchema>;

/**
 * A named event: the clock it runs on, and its period when a cited source settles it.
 * The SkyBlock clock runs 20 real minutes per SkyBlock day; the real clock is the
 * calendar.
 */
export const GameEventSchema = Type.Object(
  {
    clock: Type.Union([Type.Literal('skyblock'), Type.Literal('real')]),
    period: Type.Optional(EventPeriodSchema),
  },
  { additionalProperties: false },
);
export type GameEvent = Static<typeof GameEventSchema>;

/** Every event a way can be tagged with. Only events the gate maps or the source table use are listed. */
export const EVENT_NAMES = [
  "Jerry's Workshop",
  'Bingo',
  'Year of the Pig',
  'Spooky Festival',
  'The Great Spook',
  'New Year Celebration',
  'Year of the Seal',
  'Year of the Witch',
  'Raffle of the Century',
] as const;
export type EventName = (typeof EVENT_NAMES)[number];

/**
 * Each event's clock and period, by name. The SkyBlock periods come from the community
 * wiki's event pages (https://hypixelskyblock.minecraft.wiki/w/<event name>), whose
 * `LiveCountdown` routines state each schedule as an anchor date and a cycle. A period is
 * an event's regular schedule: runs Hypixel adds on top of it, such as a mayor's bonus
 * festival, are not modelled.
 */
export const EVENTS: DeepReadonly<Record<EventName, GameEvent>> = {
  // The wiki says it also opens for all of real December every year, which patch notes
  // confirm for 2022 (0.17, https://hypixel.net/threads/5184912/) and 2023 (0.19.8,
  // https://hypixel.net/threads/5547064/). A period holds one clock, so the December
  // opening is not modelled.
  "Jerry's Workshop": {
    clock: 'skyblock',
    period: {
      kind: 'skyblockWindow',
      start: { month: 'Late Winter', day: 1 },
      end: { month: 'Late Winter', day: 31 },
    },
  },
  // A Bingo lasts 7 days, or 14 for an Extreme or Secret Bingo; Hypixel's API gives the
  // current one's start, end and kind.
  Bingo: {
    clock: 'real',
    period: {
      kind: 'realMonthly',
      day: 1,
      time: '00:00',
      timeZone: 'America/New_York',
    },
  },
  // Each Year-of event lasts a whole SkyBlock year on a 12-year rotation (patch notes
  // 0.21.3, https://hypixel.net/threads/5853900/). Those notes have the Seal and the Pig
  // "alternate every six years", but the wiki's phases put them 5 and 7 years apart.
  'Year of the Pig': {
    clock: 'skyblock',
    period: { kind: 'skyblockYearCycle', every: 12, phase: 11 },
  },
  'Year of the Seal': {
    clock: 'skyblock',
    period: { kind: 'skyblockYearCycle', every: 12, phase: 6 },
  },
  'Year of the Witch': {
    clock: 'skyblock',
    period: { kind: 'skyblockYearCycle', every: 12, phase: 8 },
  },
  'Spooky Festival': {
    clock: 'skyblock',
    period: {
      kind: 'skyblockWindow',
      start: { month: 'Autumn', day: 29 },
      end: { month: 'Autumn', day: 31 },
    },
  },
  'New Year Celebration': {
    clock: 'skyblock',
    period: {
      kind: 'skyblockWindow',
      start: { month: 'Late Winter', day: 29 },
      end: { month: 'Late Winter', day: 31 },
    },
  },
  // Its yearly window runs from mid or late October into early November, set anew each year.
  'The Great Spook': { clock: 'real' },
  // Held about every 100 SkyBlock years, but not on a fixed rule: the Year 300 raffle
  // filled that year, while the Year 500 one ran about 12 real days from 2026-07-01,
  // starting in Year 499.
  'Raffle of the Century': { clock: 'skyblock' },
};

/**
 * The mayor perks that gate a way. A gate names a perk, not a mayor, because a mayor
 * holds only some perks per term and the minister adds one.
 */
export const MAYOR_PERKS = [
  'Chivalrous Carnival',
  'Darker Auctions',
  'Fishing Festival',
  'Mining Fiesta',
  'Mythological Ritual',
] as const;
export type MayorPerk = (typeof MAYOR_PERKS)[number];

/**
 * When an Obtain way is open:
 *
 * - `when`: only during the event.
 * - `mayorPerk`: only while the perk is active.
 */
export const EventTagSchema = Type.Union([
  Type.Object(
    { kind: Type.Literal('when'), event: Type.Enum(EVENT_NAMES) },
    { additionalProperties: false },
  ),
  Type.Object(
    { kind: Type.Literal('mayorPerk'), perk: Type.Enum(MAYOR_PERKS) },
    { additionalProperties: false },
  ),
]);
export type EventTag = Static<typeof EventTagSchema>;

export const when = (event: EventName): EventTag => ({ kind: 'when', event });
export const perk = (name: MayorPerk): EventTag => ({
  kind: 'mayorPerk',
  perk: name,
});

/**
 * A gate's identity: equal gates share a key. Every kind has a case, so a new kind fails
 * to compile here.
 */
function gateKey(gate: EventTag): string {
  switch (gate.kind) {
    case 'when':
      return `when:${gate.event}`;
    case 'mayorPerk':
      return `mayorPerk:${gate.perk}`;
  }
}

/**
 * Unions gate lists. Every `*GatesOf` merges its maps through here, so two maps that state
 * the same gate gate a record once.
 *
 * @param lists - The gate lists, in order.
 * @returns Each gate once, by value, in the order first seen.
 */
export function mergeGates(
  ...lists: readonly (readonly EventTag[])[]
): EventTag[] {
  return [
    ...new Map(lists.flat().map((gate) => [gateKey(gate), gate])).values(),
  ];
}

/**
 * A drop source's requirement line, as NEU writes it, and the gate it states. A gate
 * {@link MOB_TYPE_TAGS} already keys by mob type does not belong here too.
 */
export const REQUIREMENT_TAGS: ReadonlyMap<string, EventTag> = new Map([
  ["- Jerry's Workshop", when("Jerry's Workshop")],
  ['- Spooky Festival', when('Spooky Festival')],
  ['the Year of the Pig event.', when('Year of the Pig')],
  ['- Fishing Festival', perk('Fishing Festival')],
]);

/**
 * The gate on every drop of a mob of a type, by a type its lore states. Mythological mobs
 * spawn only from the burrows Diana's Mythological Ritual perk opens.
 */
export const MOB_TYPE_TAGS: ReadonlyMap<MobType, EventTag> = new Map([
  ['Mythological', perk('Mythological Ritual')],
]);

/**
 * A shard's Attribute Menu line, as the snapshot holds it, and the gate it states. Such a
 * line names no mob, so {@link dropGatesOf} never sees it.
 */
export const HUNT_LINE_TAGS: ReadonlyMap<string, EventTag> = new Map([
  [
    "Purchased from Brynmor's Shop while Mayor Cole's Mining Fiesta perk is active.",
    perk('Mining Fiesta'),
  ],
  [
    "Place Hunting Traps in Jerry's Workshop. (Underwater).",
    when("Jerry's Workshop"),
  ],
]);

/**
 * NPC sellers whose whole shop is gated, by seller id. Gates resting on the wiki alone or
 * contradicted by other sources are left out, such as `FEAST_BAKER_SCOTT_NPC`'s feast,
 * `LIZ_NPC`'s Stock Exchange and Einary's December-only talismans; sellers with an unlock
 * condition rather than a time, such as `GREGORY_NPC` during a dragon fight, have no
 * gate.
 */
export const SELLER_TAGS: ReadonlyMap<string, EventTag> = new Map([
  ['BINGO_NPC', when('Bingo')],
  ['FEAR_MONGERER_NPC', when('Spooky Festival')],
  ['TYASHOI_ALCHEMIST_NPC', when('The Great Spook')],
  ['VARGUL_NPC', when('The Great Spook')],
  ['EINARY_NPC', when("Jerry's Workshop")],
  ['SHERRY_NPC', when("Jerry's Workshop")],
  ['TERRY_NPC', when("Jerry's Workshop")],
  ['FROZEN_ALEX_NPC', when("Jerry's Workshop")],
  ['DOUG_NPC', perk('Chivalrous Carnival')],
  ['PIG_SHOP_NPC', when('Year of the Pig')],
  ['LUKAS_THE_AQUARIST_NPC', when('Year of the Seal')],
  ['AGNES_NPC', when('Year of the Witch')],
  ['BAKER_NPC', when('New Year Celebration')],
]);

/**
 * Sellers whose offers are gated one by one, by seller id and then output. Brynmor's
 * other offers are always open, so tagging his whole shop would gate them wrongly.
 */
export const OFFER_TAGS: ReadonlyMap<
  string,
  ReadonlyMap<string, EventTag>
> = new Map([
  [
    'BRYNMOR_NPC',
    new Map([
      ['FIESTA_FLASK', perk('Mining Fiesta')],
      ['ATTRIBUTE_SHARD_FIESTA_FORTUNE;1', perk('Mining Fiesta')],
    ]),
  ],
]);

/**
 * The gate on every Hunting way of a shard that names no mob, by shard id, for shards whose
 * lines don't state it. These are the shards of mobs of the `Mythological` type, which
 * {@link MOB_TYPE_TAGS} gates by that type; a shard that names no mob can't reach it, so
 * each such shard is listed here. Their lines, such as `Catch with Pocket Black Hole.`,
 * also appear on ungated shards, so the gate can't key on the line.
 */
export const HUNT_SHARD_TAGS: ReadonlyMap<string, EventTag> = new Map(
  [
    'ATTRIBUTE_SHARD_MYTHOLOGICAL_RULER;1', // Minos Hunter
    'ATTRIBUTE_SHARD_MYTHOLOGICAL_RESISTANCE;1', // Cretan Bull
    'ATTRIBUTE_SHARD_TREE_LURKER;1', // Harpy
    'ATTRIBUTE_SHARD_MYTHOLOGICAL_FORTUNE;1', // Minotaur
    'ATTRIBUTE_SHARD_BIG_GAME_HUNTER;1', // Sphinx
    'ATTRIBUTE_SHARD_KING_OF_GREED;1', // King Minos
  ].map((id) => [id, perk('Mythological Ritual')]),
);

/**
 * Every gate map, for the test that checks they use exactly the listed events. The table
 * in `sources.ts` is left out, because it builds its rows from this module.
 */
export const GATE_MAPS: readonly ReadonlyMap<string, EventTag>[] = [
  REQUIREMENT_TAGS,
  MOB_TYPE_TAGS,
  HUNT_LINE_TAGS,
  HUNT_SHARD_TAGS,
  SELLER_TAGS,
  ...OFFER_TAGS.values(),
];

/** The gate a map holds for a key, as a list of none or one. */
function gateIn<Key>(
  map: ReadonlyMap<Key, EventTag> | undefined,
  key: Key | undefined,
): EventTag[] {
  const gate = key === undefined ? undefined : map?.get(key);
  return gate ? [gate] : [];
}

/** The gates a mob's types give, each type's in turn. */
function mobTypeGates(types: readonly MobType[] | undefined): EventTag[] {
  return (types ?? []).flatMap((type) => gateIn(MOB_TYPE_TAGS, type));
}

/**
 * The gates on a drop source: its mob types', then those its requirement lines state.
 *
 * @param source - The drop source, of which only its requirement lines are read.
 * @param mobTypes - The types of the mob that drops it, from the mob's summary, if any.
 * @returns Each gate once, the mob types' first, then in line order.
 */
export function dropGatesOf(
  source: { readonly mobRequirements: readonly string[] },
  mobTypes: readonly MobType[] | undefined,
): EventTag[] {
  return mergeGates(
    mobTypeGates(mobTypes),
    ...source.mobRequirements.map((line) => gateIn(REQUIREMENT_TAGS, line)),
  );
}

/**
 * The gates on a shard's Hunting way that names no mob: the shard's own, then the one its
 * Attribute Menu line states.
 *
 * @param shard - The shard's id.
 * @param line - The line the way comes from, as the snapshot holds it, if any.
 * @returns Each gate once, the shard's first.
 */
export function huntGatesOf(shard: string, line?: string): EventTag[] {
  return mergeGates(
    gateIn(HUNT_SHARD_TAGS, shard),
    gateIn(HUNT_LINE_TAGS, line),
  );
}

/**
 * The gates on an NPC offer: its own, then its seller's whole shop's.
 *
 * @param recipe - A recipe; only an NPC offer can be gated.
 * @returns Each gate once, the offer's first.
 */
export function offerGatesOf(recipe: DeepReadonly<Recipe>): EventTag[] {
  if (recipe.kind !== 'npc') {
    return [];
  }
  return mergeGates(
    gateIn(OFFER_TAGS.get(recipe.seller.id), recipe.output),
    gateIn(SELLER_TAGS, recipe.seller.id),
  );
}

/**
 * The gates on a listed source: its row's own, then the seller gates of the ids it names,
 * then the gates of their mob types, because a drop from a named mob or an offer by a
 * named NPC would carry them.
 *
 * @param place - The source's row in the source table: the ids it names and its own gates.
 * @param mobTypesOf - The types of the mob an id names, from its summary, if any.
 * @returns Each gate once, in that order.
 */
export function listedGatesOf(
  {
    ids,
    tags,
  }: { readonly ids: readonly string[]; readonly tags: readonly EventTag[] },
  mobTypesOf: (id: string) => readonly MobType[] | undefined,
): EventTag[] {
  return mergeGates(
    tags,
    ...ids.map((id) => gateIn(SELLER_TAGS, id)),
    ...ids.map((id) => mobTypeGates(mobTypesOf(id))),
  );
}
