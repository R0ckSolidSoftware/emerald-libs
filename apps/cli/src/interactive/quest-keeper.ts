// Decides when what the player opened is read from its QuestStore and saved to it. It knows
// nothing of the terminal, so it stays when the terminal library changes.
import { findOpened, NO_PROGRESS, remember } from './opened.ts';
import type { Opened } from './opened.ts';
import type { QuestStore } from './quest-file.ts';

/** What one action did to one quest or page: opened it, if nothing else, and its ticks and counts. */
type Edit = {
  readonly id: string;
  readonly count: number;
  readonly added: readonly string[];
  readonly removed: readonly string[];
  /** Each item whose count changed, with its new count, undefined for none. */
  readonly counted: readonly (readonly [string, number | undefined])[];
};

/** What there is to show after an action, and why it isn't saved, if it isn't. */
export type Kept = {
  readonly opened: readonly Opened[];
  readonly failure?: {
    /** A few words for the screen. */
    readonly warning: string;
    readonly error: unknown;
  };
};

/** What changed between two lists, the latest change last. An entry that changed is a new object. */
function editsOf(
  before: readonly Opened[],
  after: readonly Opened[],
): readonly Edit[] {
  const unchanged = new Set(before);
  return after
    .filter((entry) => !unchanged.has(entry))
    .map(({ id, count, done, counts }) => {
      const { done: ticked, counts: held } =
        findOpened(before, id, count) ?? NO_PROGRESS;
      return {
        id,
        count,
        added: [...done].filter((item) => !ticked.has(item)),
        removed: [...ticked].filter((item) => !done.has(item)),
        counted: [...new Set([...held.keys(), ...counts.keys()])]
          .filter((item) => held.get(item) !== counts.get(item))
          .map((item) => [item, counts.get(item)] as const),
      };
    })
    .reverse();
}

/** The list with an edit made to it, whatever else its quest has ticked or counted. */
function replay(
  opened: readonly Opened[],
  { id, count, added, removed, counted }: Edit,
): readonly Opened[] {
  const held = findOpened(opened, id, count);
  const done = new Set(held?.done);
  const counts = new Map(held?.counts);
  added.forEach((item) => done.add(item));
  removed.forEach((item) => done.delete(item));
  counted.forEach(([item, many]) =>
    many === undefined ? counts.delete(item) : counts.set(item, many),
  );
  return remember(opened, { id, count, done, counts });
}

/**
 * Keeps what the player opens in a store that other windows share. Call the function it
 * returns after every action, with the list before and after it, and show the list it
 * answers, which is the next action's list before. An entry the action left alone must stay
 * the same object: a new one counts as opened again.
 *
 * Only what the action changed is saved, made to what the store holds at that moment, so a
 * window keeps what another saved before it. Nothing locks the store: when two windows
 * both read it before either has saved, the later save replaces what the earlier one changed.
 * A change that can't be saved, because the store can't be read or written, is kept and saved
 * by a later call. A store that can't be read is never saved over.
 */
export function questKeeper(store: QuestStore) {
  let unsaved: readonly Edit[] = [];
  return (before: readonly Opened[], after: readonly Opened[]): Kept => {
    unsaved = [...unsaved, ...editsOf(before, after)];
    let held;
    try {
      held = store.read();
    } catch (error) {
      return {
        opened: after,
        failure: { warning: "not saved: quests can't be read", error },
      };
    }
    // With nothing stored, or no longer, this window's own list is all there is.
    const opened = held ? unsaved.reduce(replay, held) : after;
    if (unsaved.length === 0) {
      return { opened };
    }
    try {
      store.save(opened);
      unsaved = [];
      return { opened };
    } catch (error) {
      return {
        opened,
        failure: { warning: "not saved: quests can't be written", error },
      };
    }
  };
}
