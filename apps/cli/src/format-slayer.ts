import type {
  Cost,
  DeepReadonly,
  ItemCatalog,
  SlayerGoal,
  SlayerRecord,
} from '@r0cksolid/emerald-core';
import { slayerLevel } from '@r0cksolid/emerald-core';
import { number, plural } from './format-ways.ts';
import { slayerTitle } from './level-names.ts';
import { textNamer } from './namer.ts';
import type { Name } from './namer.ts';
import * as style from './style.ts';

/** What a slayer's bosses cost: `5,000 coins`, or `480,000 × Mote` in the Rift. */
export const costText = (cost: DeepReadonly<Cost>, named: Name) =>
  cost.kind === 'coins'
    ? plural(cost.amount, 'coin')
    : `${number(cost.count)} × ${named(cost.id)}`;

/**
 * Words a slayer goal: the boss and its slayer's id, the XP still needed for the level
 * and the XP it starts from, with the level that XP reaches once it reaches one, then a
 * row per tier with its XP per boss, the bosses and their cost, its numbers right-aligned
 * in columns. A goal already reached says so instead of listing tiers.
 *
 * @param record - The slayer's record, which names its boss.
 * @param goal - The goal, as `slayerGoal` answers it.
 * @param catalog - Names the item a cost is paid in, such as Motes.
 */
export function formatSlayer(
  record: DeepReadonly<SlayerRecord>,
  goal: SlayerGoal,
  catalog: ItemCatalog,
): string {
  const { named } = textNamer(catalog);
  const target = `${slayerTitle(record)} ${goal.level}`;
  const current = slayerLevel(record, goal.xp);
  const start =
    current === 0
      ? `${number(goal.xp)} XP`
      : `${number(goal.xp)} XP (${slayerTitle(record)} ${current})`;
  const rows = goal.tiers.map((tier) => [
    `Tier ${tier.tier}`,
    `${number(tier.xp)} XP`,
    // The noun is padded so a count lines up with the counts of "bosses" above it.
    `${number(tier.bosses)} ${(tier.bosses === 1 ? 'boss' : 'bosses').padEnd(6)}`,
    costText(tier.cost, named),
  ]);
  const widths = rows.reduce(
    (most, row) =>
      most.map((width, index) => Math.max(width, row[index]?.length ?? 0)),
    [0, 0, 0, 0],
  );
  return [
    `${style.title(record.name)}  ${record.id}`,
    goal.xpNeeded === 0
      ? `${start} already reaches ${target}.`
      : `${number(goal.xpNeeded)} XP to ${target}, from ${start}`,
    ...(rows.length > 0 ? [''] : []),
    ...rows.map(
      (row) =>
        `  ${row.map((cell, index) => cell.padStart(widths[index] ?? 0)).join('  ')}`,
    ),
  ].join('\n');
}
