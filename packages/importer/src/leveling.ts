import { Type } from 'typebox';
import type { Snapshot } from '@r0cksolid/emerald-core';
import { readJson } from './checked.ts';

/** Where NEU keeps its level curves in a checkout. */
const LEVELING_FILE = 'constants/leveling.json';

/** A level's XP, which is always some. */
const StepSchema = Type.Integer({ minimum: 1 });

/**
 * The part of NEU's leveling file the importer reads: the XP each Catacombs level takes,
 * from level 1, and the level the curve is capped at.
 */
const LevelingSchema = Type.Object({
  catacombs: Type.Array(StepSchema),
  leveling_caps: Type.Object({ catacombs: StepSchema }),
});

/**
 * Reads the Catacombs level curve.
 *
 * @remarks
 * NEU lists the XP each level takes, past the cap too: at revision ac01500, 50 levels and
 * then 151 steps of 200,000,000. The curve keeps the running totals up to the cap and the
 * step past it once, since NEU's list of levels past the cap just stops: the curve sets
 * no cap of its own, and how far it can count is the core's `xpForLevel`'s to say.
 *
 * @param directory - The NEU checkout.
 * @returns The curve, as the snapshot's `catacombs` holds it.
 * @throws Error when the file is missing or misshapen, or when the steps past the cap are
 * missing or differ.
 */
export async function readCatacombs(
  directory: string,
): Promise<Snapshot['catacombs']> {
  const {
    catacombs: steps,
    leveling_caps: { catacombs: cap },
  } = await readJson(directory, LEVELING_FILE, LevelingSchema);
  const [overflowXp, ...overflow] = steps.slice(cap);
  if (overflowXp === undefined) {
    throw new Error(
      `${LEVELING_FILE} gives no Catacombs level past its cap of ${cap}.`,
    );
  }
  if (overflow.some((step) => step !== overflowXp)) {
    throw new Error(
      `${LEVELING_FILE} gives Catacombs levels past its cap of ${cap} different XP.`,
    );
  }
  let total = 0;
  return {
    levels: steps.slice(0, cap).map((step) => (total += step)),
    overflowXp,
  };
}
