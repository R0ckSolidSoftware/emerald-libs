import type { DropSource } from './model.ts';

/**
 * Names one of a mob's drop tables, for a drop source's `mob.id`: the mob's item id and the
 * table's tier, which tells a mob's tables apart. The tier is positional, so a mob id is
 * stable within one snapshot only: a refresh that adds, removes or reorders a mob's tables
 * renumbers them.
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
 * - `unknown`: odds the data doesn't give: no chance, a chance the importer could not
 *   read, or a count that can be zero, whose percentage is the roll's, not the odds of getting any.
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
  if (chance.kind !== 'parsed' || minCount === 0) {
    return 'unknown';
  }
  return qualifier === undefined ? 'plain' : 'qualified';
}

/** The order drop odds rank in, best first. */
const ODDS_RANK: Readonly<Record<DropOddsKind, number>> = {
  plain: 0,
  qualified: 1,
  unknown: 2,
};

/**
 * Orders drop sources for display, best odds first.
 *
 * @param sources - The drop sources of one item, or of one mob, in any order.
 * @returns A copy ordered by {@link dropOddsKind}, plain odds first, then by
 * percentage, highest first; ties go by mob level, lowest first with unlevelled mobs
 * last, then mob name, then mob id. The sources keep their type, read-only or not.
 */
export function sortDropSources<Source extends DropSource>(
  sources: readonly Source[],
): Source[] {
  // A missing or unread chance has no percentage; 0 sorts it after every other drop
  // with unknown odds.
  const percent = ({ chance }: Source) =>
    chance.kind === 'parsed' ? chance.percent : 0;
  const rank = (source: Source) => ODDS_RANK[dropOddsKind(source)];
  const level = (source: Source) => source.mob.level ?? Number.MAX_SAFE_INTEGER;
  return sources.toSorted(
    (a, b) =>
      rank(a) - rank(b) ||
      percent(b) - percent(a) ||
      level(a) - level(b) ||
      a.mob.displayName.localeCompare(b.mob.displayName, 'en') ||
      a.mob.id.localeCompare(b.mob.id, 'en'),
  );
}
