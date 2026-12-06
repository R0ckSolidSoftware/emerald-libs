// How long a plan's forge steps take for a player's Forge: its slots and time reductions.
// The plan itself models no setup, so this sits beside it and does no I/O.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import type { DeepReadonly } from './catalog.ts';
import { IdSchema, ImmutableArray } from './model.ts';
import type { ItemPlan } from './plan.ts';

/**
 * The Forge's slot range: 2 slots at Heart of the Mountain tier 2, one more per tier up to
 * 7 (Hypixel SkyBlock 0.20.6 patch notes).
 */
export const FORGE_SLOTS = { min: 2, max: 7 } as const;

/** Quick Forge's level range in the Heart of the Mountain tree; 0 is unlocked. */
export const QUICK_FORGE_LEVELS = { min: 0, max: 20 } as const;

/**
 * A player's Forge: how many slots it has, the Quick Forge level, and whether Cole's
 * Molten Forge perk is active.
 */
export type ForgeSetup = {
  readonly slots: number;
  readonly quickForge: number;
  readonly cole: boolean;
};

/** One forge step's time: the rounds its runs take across the slots, and their seconds. */
export const ForgeStepTimeSchema = Type.Object(
  {
    item: IdSchema,
    rounds: Type.Integer({ minimum: 1 }),
    seconds: Type.Integer({ minimum: 0 }),
  },
  { additionalProperties: false },
);
export type ForgeStepTime = DeepReadonly<Static<typeof ForgeStepTimeSchema>>;

/** A plan's forge time: each forge step's, in plan order, and their sum in `seconds`. */
export const ForgeTimeSchema = Type.Object(
  {
    seconds: Type.Integer({ minimum: 0 }),
    steps: ImmutableArray(ForgeStepTimeSchema),
  },
  { additionalProperties: false },
);
export type ForgeTime = DeepReadonly<Static<typeof ForgeTimeSchema>>;

/** Throws a RangeError unless `value` is a whole number within `range`. */
function checkWithin(
  value: number,
  { min, max }: { readonly min: number; readonly max: number },
  what: string,
): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(
      `${what} must be a whole number from ${min} to ${max}, not ${value}.`,
    );
  }
}

/**
 * Calculates the percentage a setup takes off every forge time, for a client to show
 * beside its boost controls.
 *
 * @remarks
 * Quick Forge at level L from 1 takes off `min(30, 10 + 0.5 × L + ⌊0.05 × L⌋ × 10)`
 * percent, so 10.5 at level 1, 19.5 at 19 and 30 at 20, and nothing at level 0 (SkyHanni's
 * `HotmData.kt` and the community wiki's Quick Forge page). Cole's Molten Forge perk takes
 * off 25 percent of what Quick Forge leaves, so the two multiply: the time kept is
 * `(1 − quick / 100) × (1 − cole / 100)`, and the most taken off is 47.5 percent, at
 * Quick Forge 20 with Cole. A Hypixel forum report of 29 March 2025, "Forge time reduced
 * 47.5% instead of 55%"
 * (https://hypixel.net/threads/forge-time-reduced-47-5-instead-of-55.5881315/), saw an
 * 18-hour Mithril Plate take 9 h 27 min at Quick Forge 20 with Cole, which is 52.5 percent
 * of 18 hours, and SkyBlock PV's `ForgeTimeData.kt` (github.com/meowdding/skyblock-pv)
 * multiplies Quick Forge's factor by 0.75 for Cole. The community wiki's The Forge page
 * says the two stack additively, to 55, which that observed time contradicts. The Gemstone
 * Gauntlet's Kinetic ability is left out, since it depends on what the player does while
 * waiting.
 *
 * @param setup - The Quick Forge level and whether Cole's perk is active.
 * @returns The percentage, from 0 to 47.5, not always a whole number (32.875 at Quick
 * Forge 1 with Cole).
 * @throws RangeError for a Quick Forge level that is not a whole number within
 * {@link QUICK_FORGE_LEVELS}.
 */
export function forgeReduction({
  quickForge,
  cole,
}: Pick<ForgeSetup, 'quickForge' | 'cole'>): number {
  checkWithin(quickForge, QUICK_FORGE_LEVELS, 'The Quick Forge level');
  const quick =
    quickForge === 0
      ? 0
      : Math.min(
          30,
          10 + 0.5 * quickForge + Math.floor(0.05 * quickForge) * 10,
        );
  return 100 - (100 - quick) * (cole ? 0.75 : 1);
}

/**
 * Calculates how long a plan's forge steps take for a setup. It is an upper bound.
 *
 * @remarks
 * Each forge step runs on its own: its runs fill the slots in rounds, `ceil(runs / slots)`,
 * and different items never share a round, so a load mixing items is overestimated. A
 * step's time is its rounds × its recipe's seconds per run, less {@link forgeReduction}'s
 * percentage. It is rounded to the nearest second while under one minute, and from one
 * minute up to the nearest minute, so the seconds are then a multiple of 60. The total is
 * the sum of the steps' seconds, so the rows add up to it. Steps at other stations are left
 * out.
 *
 * @param plan - The plan, as `itemPlan` gives it.
 * @param setup - The slots, within {@link FORGE_SLOTS}, and the reductions.
 * @returns The forge steps' times in plan order, and their sum.
 * @throws RangeError for slots or a Quick Forge level that is not a whole number within
 * {@link FORGE_SLOTS} or {@link QUICK_FORGE_LEVELS}.
 */
export function forgeTime(plan: ItemPlan, setup: ForgeSetup): ForgeTime {
  checkWithin(setup.slots, FORGE_SLOTS, 'The slot count');
  const kept = 100 - forgeReduction(setup);
  const steps = plan.steps.flatMap(({ item, way, runs }): ForgeStepTime[] => {
    if (way.method !== 'forging') {
      return [];
    }
    const rounds = Math.ceil(runs / setup.slots);
    const exact = (rounds * way.record.durationSeconds * kept) / 100;
    const seconds =
      exact < 60 ? Math.round(exact) : Math.round(exact / 60) * 60;
    return [{ item, rounds, seconds }];
  });
  return {
    seconds: steps.reduce((total, step) => total + step.seconds, 0),
    steps,
  };
}
