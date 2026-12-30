import { expect, it } from 'vitest';
import { NOTHING_SAVED, remember } from './opened.ts';
import type { Opened, Saved } from './opened.ts';
import type { QuestStore } from './quest-file.ts';
import { questKeeper } from './quest-keeper.ts';

/** A store in memory; a test sets `broken` to make reading or saving fail. */
function memoryStore(): QuestStore & {
  held: Saved | undefined;
  broken?: 'read' | 'save' | undefined;
} {
  return {
    held: undefined,
    read() {
      if (this.broken === 'read') {
        throw new Error('damaged');
      }
      return this.held;
    },
    save(saved) {
      if (this.broken === 'save') {
        throw new Error('disk full');
      }
      this.held = saved;
    },
  };
}

/** What is kept when only these quests are. */
const quests = (...opened: Opened[]): Saved => ({ ...NOTHING_SAVED, opened });

const quest = (id: string, ...done: string[]): Opened => ({
  id,
  count: 1,
  done: new Set(done),
  counts: new Map(),
});

/** Quest A with these counts and ticks. */
const counted = (
  counts: Record<string, number>,
  ...done: string[]
): Opened => ({
  ...quest('A', ...done),
  counts: new Map(Object.entries(counts)),
});

/** A window on a store, whose quests are ticked as the player last saw them. */
function windowOn(store: QuestStore) {
  const keep = questKeeper(store);
  let kept = keep(NOTHING_SAVED, NOTHING_SAVED);
  return {
    /** Leaves a quest with these ticks, or, with no quest, moves without changing one. */
    act: (changed?: Opened) => {
      const { opened, xp } = kept;
      kept = keep(kept, {
        opened: changed ? remember(opened, changed) : opened,
        xp,
      });
      return kept;
    },
    /** Enters a total XP. */
    enter: (id: string, xp: number) => {
      kept = keep(kept, {
        opened: kept.opened,
        xp: new Map([...kept.xp, [id, xp]]),
      });
      return kept;
    },
    shown: () => kept,
  };
}

it("adds to another window's ticks, on other quests and on the same one", () => {
  const store = memoryStore();
  const [one, two] = [windowOn(store), windowOn(store)];
  one.act(quest('A'));
  two.act(quest('A'));
  two.act(quest('B', 'b'));
  // Neither has seen the other's tick of A yet, and both tick `same`.
  one.act(quest('A', 'same', 'x'));
  two.act(quest('A', 'same', 'y'));
  expect(store.held).toEqual(
    quests(quest('A', 'same', 'x', 'y'), quest('B', 'b')),
  );
  one.act();
  expect(one.shown()).toEqual(store.held);
  // Having seen them all, one of them unticks a row and the others stay.
  one.act(quest('A', 'x', 'y'));
  expect(store.held?.opened[0]).toEqual(quest('A', 'x', 'y'));
});

it("changes only the counts it entered or cleared, beside another window's", () => {
  const store = memoryStore();
  const [one, two] = [windowOn(store), windowOn(store)];
  one.act(counted({ x: 5, y: 6 }));
  two.act();
  // One enters another number for x and clears y, and two, not having seen it, counts z.
  one.act(counted({ x: 7 }));
  two.act(counted({ x: 5, y: 6, z: 8 }, 't'));
  expect(store.held).toEqual(quests(counted({ x: 7, z: 8 }, 't')));
});

it('keeps what another window changed since, when it starts a quest over', () => {
  const store = memoryStore();
  const [one, two] = [windowOn(store), windowOn(store)];
  const newer = quests(counted({ x: 7 }));
  one.act(counted({ x: 5, y: 6 }, 't'));
  two.act();
  two.act(counted({ x: 7, y: 6 }, 't'));
  one.act(quest('A'));
  expect(one.shown()).toEqual(newer);
  expect(store.held).toEqual(newer);

  // The same once a failed save is retried, whatever it had changed itself before.
  one.act();
  store.broken = 'read';
  one.act(counted({ x: 8 }, 'u'));
  one.act(quest('A'));
  store.broken = undefined;
  two.act(counted({ x: 9 }, 'u'));
  expect(one.act()).toEqual(quests(counted({ x: 9 }, 'u')));
  // Having seen them, it clears them.
  expect(one.act(quest('A'))).toEqual(quests(quest('A')));
});

it("never clears what it has read another window's value in place of, after a failed save", () => {
  const store = memoryStore();
  const [one, two] = [windowOn(store), windowOn(store)];
  one.act(counted({ x: 5, y: 6 }, 't', 'u'));
  two.act();
  // One reads the 7 and the missing tick in its reset, whose save fails.
  two.act(counted({ x: 7, y: 6 }, 'u'));
  store.broken = 'save';
  expect(one.act(quest('A'))).toMatchObject(quests(counted({ x: 7 })));
  store.broken = undefined;
  // The same values as before the reset, but the other window's now.
  two.act(counted({ x: 5, y: 6 }, 't', 'u'));
  // The rest of the reset is still made.
  const kept = quests(counted({ x: 5 }, 't'));
  expect(one.act()).toEqual(kept);
  expect(store.held).toEqual(kept);

  // The same when one had entered a number of its own over the value it read.
  two.act();
  store.broken = 'save';
  one.act(counted({ x: 8 }, 't'));
  store.broken = undefined;
  two.act(counted({ x: 7 }, 't'));
  store.broken = 'save';
  one.act();
  store.broken = undefined;
  two.act(counted({ x: 5 }, 't'));
  expect(one.act(quest('A'))).toEqual(quests(counted({ x: 5 })));
});

it("saves only the XP it entered, beside another window's, once it can", () => {
  const store = memoryStore();
  const [one, two] = [windowOn(store), windowOn(store)];
  one.enter('wolf', 100);
  store.broken = 'save';
  // Two has not seen the wolf XP, and can't save its own yet.
  expect(two.enter('mage', 5).failure).toBeDefined();
  store.broken = undefined;
  one.enter('wolf', 200);
  expect(two.act().failure).toBeUndefined();
  expect(store.held?.xp).toEqual(
    new Map([
      ['wolf', 200],
      ['mage', 5],
    ]),
  );
});

it('never saves over a store it cannot read, and adds to it once it can', () => {
  const store = memoryStore();
  store.held = quests(quest('A', 'before'), quest('B', 'b'));
  store.broken = 'read';
  const window = windowOn(store);
  expect(window.act(quest('A', 'x'))).toMatchObject({
    opened: [quest('A', 'x')],
    failure: { warning: "not saved: quests can't be read" },
  });
  expect(store.held.opened).toHaveLength(2);

  store.broken = undefined;
  expect(window.act()).toEqual(
    quests(quest('A', 'before', 'x'), quest('B', 'b')),
  );
  expect(store.held).toEqual(window.shown());
});

it('saves what a failed save left out, with what another window saved since', () => {
  const store = memoryStore();
  const window = windowOn(store);
  store.broken = 'save';
  expect(window.act(quest('A', 'x'))).toMatchObject({
    opened: [quest('A', 'x')],
    failure: { warning: "not saved: quests can't be written" },
  });

  store.broken = undefined;
  store.held = quests(quest('B', 'b'));
  expect(window.act()).toEqual(quests(quest('A', 'x'), quest('B', 'b')));
  expect(store.held).toEqual(window.shown());
});

it('saves the whole list again when the stored one is gone', () => {
  const store = memoryStore();
  const window = windowOn(store);
  window.act(quest('A', 'x'));
  store.held = undefined;
  window.act(quest('B', 'b'));
  expect(store.held).toEqual(quests(quest('B', 'b'), quest('A', 'x')));
});
