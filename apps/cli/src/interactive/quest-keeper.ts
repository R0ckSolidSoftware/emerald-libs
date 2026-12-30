// Decides when what the player opened, and the XP they entered, is read from its QuestStore
// and saved to it. It knows nothing of the terminal, so it stays when the terminal library
// changes.
import { findOpened, NO_PROGRESS, remember } from './opened.ts';
import type { Opened, Progress, Saved } from './opened.ts';
import type { QuestStore } from './quest-file.ts';

/**
 * A value this window changed and has not saved: the one it had last seen, and the one it left.
 * Undefined is none: no tick, no count.
 */
type Change<Value> = {
  readonly seen: Value | undefined;
  readonly now: Value | undefined;
};
type Changes<Value> = ReadonlyMap<string, Change<Value>>;

/** What this window changed in one quest or page: opened it, if nothing else. */
type Edit = {
  readonly id: string;
  readonly count: number;
  readonly ticks: Changes<true>;
  readonly counts: Changes<number>;
};

/** What there is to show after an action, and why it isn't saved, if it isn't. */
export type Kept = Saved & {
  readonly failure?: {
    /** A few words for the screen. */
    readonly warning: string;
    readonly error: unknown;
  };
};

/**
 * The changes with those between `before` and `after` added. A value changed again is one
 * change, from what this window saw before it first changed it, unless it has since seen
 * another window's.
 */
function withChanges<Value>(
  changes: Changes<Value>,
  before: ReadonlyMap<string, Value>,
  after: ReadonlyMap<string, Value>,
): Changes<Value> {
  const changed = [...new Set([...before.keys(), ...after.keys()])]
    .filter((key) => before.get(key) !== after.get(key))
    .map((key): [string, Change<Value>] => {
      const shown = before.get(key);
      const earlier = changes.get(key);
      const seen = earlier?.now === shown ? earlier?.seen : shown;
      return [key, { seen, now: after.get(key) }];
    });
  return new Map([...changes, ...changed]);
}

/**
 * The values held with the changes made to them. A value is cleared only while it is still the
 * one this window saw, so what another window left in its place since stays.
 */
function replay<Value>(
  held: ReadonlyMap<string, Value>,
  changes: Changes<Value>,
): ReadonlyMap<string, Value> {
  const values = new Map(held);
  changes.forEach(({ seen, now }, key) => {
    if (now !== undefined) {
      values.set(key, now);
    } else if (values.get(key) === seen) {
      values.delete(key);
    }
  });
  return values;
}

const ticksOf = ({ done }: Progress): ReadonlyMap<string, true> =>
  new Map([...done].map((item) => [item, true]));

/**
 * The edits with what changed between two lists added, the latest last. An entry that changed
 * is a new object.
 */
function withEdits(
  edits: readonly Edit[],
  before: readonly Opened[],
  after: readonly Opened[],
): readonly Edit[] {
  const unchanged = new Set(before);
  return after
    .filter((entry) => !unchanged.has(entry))
    .toReversed()
    .reduce((all, entry) => {
      const { id, count } = entry;
      const earlier = all.find(
        (edit) => edit.id === id && edit.count === count,
      );
      const shown = findOpened(before, id, count) ?? NO_PROGRESS;
      return [
        ...all.filter((edit) => edit !== earlier),
        {
          id,
          count,
          ticks: withChanges(
            earlier?.ticks ?? new Map(),
            ticksOf(shown),
            ticksOf(entry),
          ),
          counts: withChanges(
            earlier?.counts ?? new Map(),
            shown.counts,
            entry.counts,
          ),
        },
      ];
    }, edits);
}

/** The list with an edit made to it, whatever else its quest has ticked or counted. */
function replayEdit(
  opened: readonly Opened[],
  { id, count, ticks, counts }: Edit,
): readonly Opened[] {
  const held = findOpened(opened, id, count) ?? NO_PROGRESS;
  return remember(opened, {
    id,
    count,
    done: new Set(replay(ticksOf(held), ticks).keys()),
    counts: replay(held.counts, counts),
  });
}

/**
 * Keeps what the player opens, and the XP they enter, in a store that other windows share.
 * Call the function it returns after every action, with what there was before and after it,
 * and show what it answers, which is the next action's before. An opened entry the action left
 * alone must stay the same object: a new one counts as opened again.
 *
 * Only what the action changed is saved, made to what the store holds at that moment, so a
 * window keeps what another saved before it. A tick or count it cleared, as starting a quest
 * over does, stays when another window has changed it since this one last saw it. Nothing locks
 * the store: when two windows both read it before either has saved, the later save replaces
 * what the earlier one changed. A change that can't be saved, because the store can't be read
 * or written, is kept and saved by a later call. A store that can't be read is never saved
 * over.
 */
export function questKeeper(store: QuestStore) {
  let unsaved: readonly Edit[] = [];
  let unsavedXp: Changes<number> = new Map();
  return (before: Saved, { opened, xp }: Saved): Kept => {
    unsaved = withEdits(unsaved, before.opened, opened);
    unsavedXp = withChanges(unsavedXp, before.xp, xp);
    let held;
    try {
      held = store.read();
    } catch (error) {
      return {
        opened,
        xp,
        failure: { warning: "not saved: quests can't be read", error },
      };
    }
    // With nothing stored, or no longer, what this window has is all there is.
    const kept: Saved = held
      ? {
          opened: unsaved.reduce(replayEdit, held.opened),
          xp: replay(held.xp, unsavedXp),
        }
      : { opened, xp };
    if (unsaved.length === 0 && unsavedXp.size === 0) {
      return kept;
    }
    try {
      store.save(kept);
      unsaved = [];
      unsavedXp = new Map();
      return kept;
    } catch (error) {
      return {
        ...kept,
        failure: { warning: "not saved: quests can't be written", error },
      };
    }
  };
}
