// When an Obtain way is open: the named events and mayor perks that gate it, and the
// hand-kept map that tags ways with them. A listed source's own gates are in its table in
// `sources.ts`. Nothing here computes when an event next opens.
import { Type, type Static } from 'typebox';
import type { DeepReadonly } from './catalog.ts';
import type { MobKind } from './category.ts';
import type { DropSource, Recipe } from './model.ts';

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
 * A named event: the clock it runs on, and its period when a primary source settles it.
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

/** Every event a way can be tagged with. Only events the tag map or the source table uses are listed. */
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
 * Each event's clock and period, by name. Jerry's Workshop is reported to also open all
 * of real December, but no source states it, so that is not modelled.
 */
export const EVENTS: DeepReadonly<Record<EventName, GameEvent>> = {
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
  'Year of the Pig': {
    clock: 'skyblock',
    period: { kind: 'skyblockYearCycle', every: 12, phase: 11 },
  },
  // No primary source settles the periods of the events below.
  'Spooky Festival': { clock: 'skyblock' },
  // Its yearly window runs from mid or late October into early November, set anew each year.
  'The Great Spook': { clock: 'real' },
  'New Year Celebration': { clock: 'skyblock' },
  'Year of the Seal': { clock: 'skyblock' },
  'Year of the Witch': { clock: 'skyblock' },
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
 * A drop source's requirement line, as NEU writes it, and the gate it states. A gate
 * {@link MOB_KIND_TAGS} already keys by mob kind does not belong here too.
 */
export const REQUIREMENT_TAGS: ReadonlyMap<string, EventTag> = new Map([
  ["- Jerry's Workshop", when("Jerry's Workshop")],
  ['- Spooky Festival', when('Spooky Festival')],
  ['the Year of the Pig event.', when('Year of the Pig')],
  ['- Fishing Festival', perk('Fishing Festival')],
]);

/**
 * The gate on every drop of a kind of mob, by the kind its name states. Mythological
 * creatures spawn only from the burrows Diana's Mythological Ritual perk opens. Their
 * name marks all of them, where NEU's "- Griffin" requirement line marks only some.
 */
export const MOB_KIND_TAGS: ReadonlyMap<MobKind, EventTag> = new Map([
  ['Mythological Creature', perk('Mythological Ritual')],
]);

/**
 * A shard's Attribute Menu line, as the snapshot holds it, and the gate it states. Such a
 * line names no mob, so {@link dropTagsOf} never sees it.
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
 * The gates on a drop source: its mob kind's, then those its requirement lines state.
 *
 * @param source - The drop source.
 * @param mobKind - The kind of mob that drops it, from the mob's summary, if any.
 * @returns Each gate once, the mob kind's first, then in line order.
 */
export function dropTagsOf(
  source: DeepReadonly<DropSource>,
  mobKind: MobKind | undefined,
): EventTag[] {
  const kindTag = mobKind && MOB_KIND_TAGS.get(mobKind);
  return [
    ...new Set([
      ...(kindTag ? [kindTag] : []),
      ...source.mobRequirements.flatMap((line) => {
        const tag = REQUIREMENT_TAGS.get(line);
        return tag ? [tag] : [];
      }),
    ]),
  ];
}

/**
 * The gate on every Hunting way of a shard that names no mob, by shard id, for shards whose
 * lines don't state it. These are the shards of Mythological Creatures, which spawn only
 * from the burrows Diana's Mythological Ritual perk opens. Their lines, such as `Catch with
 * Pocket Black Hole.`, also appear on ungated shards, so the gate can't key on the line.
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
 * The gate on a shard's Hunting way that names no mob: the shard's own, or else the one
 * its Attribute Menu line states.
 *
 * @param shard - The shard's id.
 * @param line - The line the way comes from, as the snapshot holds it, if any.
 * @returns The way's tag, or none.
 */
export function huntTagsOf(shard: string, line?: string): EventTag[] {
  const tag =
    HUNT_SHARD_TAGS.get(shard) ??
    (line === undefined ? undefined : HUNT_LINE_TAGS.get(line));
  return tag ? [tag] : [];
}

/**
 * The gate on an NPC offer: its own, or else its seller's whole shop's.
 *
 * @param recipe - A recipe; only an NPC offer can be gated.
 * @returns The offer's tag, or none.
 */
export function offerTagsOf(recipe: DeepReadonly<Recipe>): EventTag[] {
  if (recipe.kind !== 'npc') return [];
  const tag =
    OFFER_TAGS.get(recipe.seller.id)?.get(recipe.output) ??
    SELLER_TAGS.get(recipe.seller.id);
  return tag ? [tag] : [];
}
