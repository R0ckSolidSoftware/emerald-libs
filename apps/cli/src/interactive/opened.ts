// What the player keeps between runs: what they opened, latest first, with each quest's ticks
// and counts, the one place a quest's progress lives, and the XP they entered. Pure: the
// reducer changes it, and a QuestStore keeps it.

/** How many of the entries not in progress the palette lists. */
const LISTED = 8;

/** The most of an item one quest can make. */
export const MAX_COUNT = 1_000_000;

/** What the player has of a quest's items. */
export type Progress = {
  /** The items of the rows ticked off: the player has all the quest needs of each. */
  readonly done: ReadonlySet<string>;
  /**
   * How many of an item the player entered, at least one and fewer than its row needs, by
   * item. A row ticked after that keeps its count, for when it is unticked.
   */
  readonly counts: ReadonlyMap<string, number>;
};

/**
 * A quest or page the player opened. Its item and count name it together, since a tick
 * means having as many as that count needs. A page has a count of 1, and no progress but that
 * of a quest its item had with another snapshot.
 */
export type Opened = Progress & {
  readonly id: string;
  readonly count: number;
};

/**
 * The XP the player entered: their total, by the id of the slayer, Catacombs or the class it is
 * in, and what one run of a Catacombs floor gives them, by the floor's, such as `F7` or `M7`.
 */
export type SavedXp = ReadonlyMap<string, number>;

/** Everything kept between runs. */
export type Saved = {
  /** What was opened, latest first, with each quest's progress. */
  readonly opened: readonly Opened[];
  readonly xp: SavedXp;
};

export const NOTHING_SAVED: Saved = { opened: [], xp: new Map() };

export const NO_PROGRESS: Progress = { done: new Set(), counts: new Map() };

/** Whether a quest has any tick or count. */
export const isStarted = ({ done, counts }: Progress) =>
  done.size > 0 || counts.size > 0;

/** Whether a quest is started and not complete, which ticking its own item makes it. */
export const inProgress = (opened: Opened) =>
  isStarted(opened) && !opened.done.has(opened.id);

/** How many of each item the player has, for `remaining`: no end of one ticked off. */
export const inHand = ({
  done,
  counts,
}: Progress): ReadonlyMap<string, number> =>
  new Map([
    ...counts,
    ...[...done].map((item): [string, number] => [item, Infinity]),
  ]);

/** The entry for a count of an item, if it was opened. */
export const findOpened = (
  opened: readonly Opened[],
  id: string,
  count: number,
) => opened.find((each) => each.id === id && each.count === count);

/** Every entry that `always` holds for and the latest few of the others, in the list's order. */
function latest(
  opened: readonly Opened[],
  always: (each: Opened) => boolean,
): readonly Opened[] {
  const kept = new Set(opened.filter((each) => !always(each)).slice(0, LISTED));
  return opened.filter((each) => always(each) || kept.has(each));
}

/** What the palette lists of what was opened: every quest in progress, and the latest others. */
export const listed = (opened: readonly Opened[]) => latest(opened, inProgress);

/**
 * Puts an entry first, in place of the one for the same item and count. A started one is
 * never forgotten, complete or not, so Esc always comes back to its progress; the oldest
 * others are. The entry must be a new object, which is how a questKeeper sees that it changed.
 */
export function remember(
  opened: readonly Opened[],
  entry: Opened,
): readonly Opened[] {
  const replaced = findOpened(opened, entry.id, entry.count);
  return latest(
    [entry, ...opened.filter((each) => each !== replaced)],
    isStarted,
  );
}
