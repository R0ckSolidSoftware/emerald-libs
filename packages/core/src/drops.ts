import type { DropSource } from './model.ts';

/**
 * Names one of a mob's drop tables, for a drop source's `mob.id`: the mob's item id and the
 * table's tier, which tells a mob's tables apart.
 *
 * @param itemId - The mob's item id, such as `MAGE_OUTLAW_MINIBOSS`.
 * @param tier - The drop table's position among the mob's tables, from 0.
 * @returns The mob id, such as `MAGE_OUTLAW_MINIBOSS__0`.
 */
export function mobId(itemId: string, tier: number): string {
  return `${itemId}__${tier}`;
}

/**
 * How a drop's odds can be read, best first, which both orders drops and words them:
 *
 * - `plain`: a percentage per kill.
 * - `qualified`: a percentage under a condition, such as "per hit".
 * - `unknown`: odds the data doesn't give: a chance the importer could not read, or a
 *   count that can be zero, whose percentage is the roll's, not the odds of getting any.
 */
export type DropOddsKind = 'plain' | 'qualified' | 'unknown';

/**
 * Tells how a drop's odds can be read.
 *
 * @param source - The drop's chance, qualifier and lowest count.
 * @returns Its {@link DropOddsKind}.
 */
export function dropOddsKind({
  chance,
  qualifier,
  minCount,
}: Pick<DropSource, 'chance' | 'qualifier' | 'minCount'>): DropOddsKind {
  if (chance.kind === 'raw' || minCount === 0) return 'unknown';
  return qualifier === undefined ? 'plain' : 'qualified';
}
