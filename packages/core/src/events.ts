// When an Obtain way is open: the named events and mayor perks that gate it, and the
// hand-kept map that tags ways with them. Nothing here computes when an event next opens.
import { Type, type Static } from 'typebox';
import type { DeepReadonly } from './catalog.ts';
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
 *   It stores no length, which can differ by month.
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

/** Every event a way can be tagged with. Only events the tag map uses are listed. */
export const EVENT_NAMES = [
  "Jerry's Workshop",
  'Bingo',
  'Year of the Pig',
  'Spooky Festival',
  'The Great Spook',
  'New Year Celebration',
  'Year of the Seal',
  'Year of the Witch',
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
  // No primary source settles these periods.
  'Spooky Festival': { clock: 'skyblock' },
  'The Great Spook': { clock: 'real' },
  'New Year Celebration': { clock: 'skyblock' },
  'Year of the Seal': { clock: 'skyblock' },
  'Year of the Witch': { clock: 'skyblock' },
};

/**
 * The mayor perks that gate a way. A gate names a perk, not a mayor, because a mayor
 * holds only some perks per term and the minister adds one.
 */
export const MAYOR_PERKS = [
  'Chivalrous Carnival',
  'Fishing Festival',
  'Mining Fiesta',
  'Mythological Ritual',
] as const;
export type MayorPerk = (typeof MAYOR_PERKS)[number];

/**
 * The facts an Obtain way can carry:
 *
 * - `when`: it is open only during the event.
 * - `mayorPerk`: it is open only while the perk is active.
 */
export const ObtainTagSchema = Type.Union([
  Type.Object(
    { kind: Type.Literal('when'), event: Type.Enum(EVENT_NAMES) },
    { additionalProperties: false },
  ),
  Type.Object(
    { kind: Type.Literal('mayorPerk'), perk: Type.Enum(MAYOR_PERKS) },
    { additionalProperties: false },
  ),
]);
export type ObtainTag = Static<typeof ObtainTagSchema>;

const when = (event: EventName): ObtainTag => ({ kind: 'when', event });
const perk = (name: MayorPerk): ObtainTag => ({
  kind: 'mayorPerk',
  perk: name,
});

/** A drop source's requirement line, as NEU writes it, and the gate it states. */
export const REQUIREMENT_TAGS: ReadonlyMap<string, ObtainTag> = new Map([
  ["- Jerry's Workshop", when("Jerry's Workshop")],
  ['- Spooky Festival', when('Spooky Festival')],
  ['the Year of the Pig event.', when('Year of the Pig')],
  ['- Fishing Festival', perk('Fishing Festival')],
  // A mythological creature's spawn chance by Griffin pet rarity; such creatures spawn
  // only from Mythological Ritual burrows. Creatures whose NEU entry lacks the line, such
  // as the Cretan Bulls and King Minos, go untagged.
  ['- Griffin', perk('Mythological Ritual')],
]);

/**
 * NPC sellers whose whole shop is gated, by seller id. Gates resting on the wiki alone or
 * contradicted by other sources are left out, such as `FEAST_BAKER_SCOTT_NPC`'s feast,
 * `LIZ_NPC`'s Stock Exchange and Einary's December-only talismans; sellers with an unlock
 * condition rather than a time, such as `GREGORY_NPC`, have no gate.
 */
export const SELLER_TAGS: ReadonlyMap<string, ObtainTag> = new Map([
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
  ReadonlyMap<string, ObtainTag>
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
 * The gates a drop source's requirement lines state.
 *
 * @param source - The drop source.
 * @returns One tag per mapped line, each once, in line order.
 */
export function dropTagsOf(source: DeepReadonly<DropSource>): ObtainTag[] {
  return [
    ...new Set(
      source.mobRequirements.flatMap((line) => {
        const tag = REQUIREMENT_TAGS.get(line);
        return tag ? [tag] : [];
      }),
    ),
  ];
}

/**
 * The gate on an NPC offer: its own, or else its seller's whole shop's.
 *
 * @param recipe - A recipe; only an NPC offer can be gated.
 * @returns The offer's tag, or none.
 */
export function offerTagsOf(recipe: DeepReadonly<Recipe>): ObtainTag[] {
  if (recipe.kind !== 'npc') return [];
  const tag =
    OFFER_TAGS.get(recipe.seller.id)?.get(recipe.output) ??
    SELLER_TAGS.get(recipe.seller.id);
  return tag ? [tag] : [];
}
