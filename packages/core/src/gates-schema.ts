// The schemas of the gates and of the events behind them.
import { z } from 'zod'
import { EVENT_NAMES, MAYOR_PERKS, SKYBLOCK_MONTHS } from './gates.ts'

const SkyBlockDateSchema = z.strictObject({
  month: z.enum(SKYBLOCK_MONTHS),
  day: z.int().min(1).max(31),
})

/**
 * When an event recurs, as a rule, never a computed next time:
 *
 * - `skyblockWindow`: from one SkyBlock date to another, both included, every year.
 * - `skyblockYearCycle`: the whole SkyBlock year, when `year % every == phase`.
 * - `realMonthly`: starts on a day of each real month at a time in an IANA time zone.
 *   It stores no length, which can differ from one month's event to the next.
 */
export const EventPeriodSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('skyblockWindow'),
    start: SkyBlockDateSchema,
    end: SkyBlockDateSchema,
  }),
  z.strictObject({
    kind: z.literal('skyblockYearCycle'),
    every: z.int().min(1),
    phase: z.int().min(0),
  }),
  z.strictObject({
    kind: z.literal('realMonthly'),
    day: z.int().min(1).max(31),
    time: z.string().regex(/^[0-2][0-9]:[0-5][0-9]$/),
    timeZone: z.string().min(1),
  }),
])
export type EventPeriod = z.infer<typeof EventPeriodSchema>

/**
 * A named event: the clock it runs on, and its period when a cited source settles it.
 * The SkyBlock clock runs 20 real minutes per SkyBlock day; the real clock is the
 * calendar.
 */
export const GameEventSchema = z.strictObject({
  clock: z.enum(['skyblock', 'real']),
  period: EventPeriodSchema.exactOptional(),
})
export type GameEvent = z.infer<typeof GameEventSchema>

/**
 * When an Obtain way is open:
 *
 * - `when`: only during the event.
 * - `mayorPerk`: only while the perk is active.
 */
export const EventTagSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('when'), event: z.enum(EVENT_NAMES) }),
  z.strictObject({ kind: z.literal('mayorPerk'), perk: z.enum(MAYOR_PERKS) }),
])
export type EventTag = z.infer<typeof EventTagSchema>
