// What the player has opened, latest first, with each quest's ticks: the one place a
// quest's progress lives. Pure: the reducer changes it, and a QuestStore keeps it between runs.

/** How many of the entries not in progress are remembered. */
const RECENT = 8;

/** The most of an item one quest can make. */
export const MAX_COUNT = 1_000_000;

/**
 * A quest or page the player opened. Its item and count name it together, since a tick
 * means having as many as that count needs. A page has a count of 1 and no ticks.
 */
export type Opened = {
  readonly id: string;
  readonly count: number;
  /** The items of the rows ticked off. */
  readonly done: ReadonlySet<string>;
};

/** Whether a quest has ticks and is not complete, which ticking its own item makes it. */
export const inProgress = ({ id, done }: Opened) =>
  done.size > 0 && !done.has(id);

/** The count an item opens at when none is asked for: its latest quest in progress's, else one. */
export const resumedCount = (opened: readonly Opened[], id: string) =>
  opened.find((each) => each.id === id && inProgress(each))?.count ?? 1;

/** The entry for a count of an item, if it was opened. */
export const findOpened = (
  opened: readonly Opened[],
  id: string,
  count: number,
) => opened.find((each) => each.id === id && each.count === count);

/**
 * Puts an entry first, in place of the one for the same item and count. Every quest in
 * progress stays, and the latest few of the rest.
 */
export function remember(
  opened: readonly Opened[],
  entry: Opened,
): readonly Opened[] {
  const replaced = findOpened(opened, entry.id, entry.count);
  const all = [entry, ...opened.filter((each) => each !== replaced)];
  const recent = new Set(
    all.filter((each) => !inProgress(each)).slice(0, RECENT),
  );
  return all.filter((each) => inProgress(each) || recent.has(each));
}
