import { expect, it } from 'vitest';
import { remember } from './opened.ts';
import type { Opened } from './opened.ts';
import type { QuestStore } from './quest-file.ts';
import { questKeeper } from './quest-keeper.ts';

/** A store in memory; a test sets `broken` to make reading or saving fail. */
function memoryStore(): QuestStore & {
  held: readonly Opened[] | undefined;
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
    save(opened) {
      if (this.broken === 'save') {
        throw new Error('disk full');
      }
      this.held = opened;
    },
  };
}

const quest = (id: string, ...done: string[]): Opened => ({
  id,
  count: 1,
  done: new Set(done),
  counts: new Map(),
});

/** A window on a store, whose quests are ticked as the player last saw them. */
function windowOn(store: QuestStore) {
  const keep = questKeeper(store);
  let kept = keep([], []);
  return {
    /** Leaves a quest with these ticks, or, with no quest, moves without changing one. */
    act: (changed?: Opened) => {
      const before = kept.opened;
      kept = keep(before, changed ? remember(before, changed) : before);
      return kept;
    },
    shown: () => kept.opened,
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
  expect(store.held).toEqual([quest('A', 'same', 'x', 'y'), quest('B', 'b')]);
  one.act();
  expect(one.shown()).toEqual(store.held);
  // Having seen them all, one of them unticks a row and the others stay.
  one.act(quest('A', 'x', 'y'));
  expect(store.held?.[0]).toEqual(quest('A', 'x', 'y'));
});

it("changes only the counts it entered or cleared, beside another window's", () => {
  const store = memoryStore();
  const [one, two] = [windowOn(store), windowOn(store)];
  const counted = (counts: Record<string, number>, ...done: string[]) => ({
    ...quest('A', ...done),
    counts: new Map(Object.entries(counts)),
  });
  one.act(counted({ x: 5, y: 6 }));
  two.act();
  // One enters another number for x and clears y, and two, not having seen it, counts z.
  one.act(counted({ x: 7 }));
  two.act(counted({ x: 5, y: 6, z: 8 }, 't'));
  expect(store.held).toEqual([counted({ x: 7, z: 8 }, 't')]);
});

it('never saves over a store it cannot read, and adds to it once it can', () => {
  const store = memoryStore();
  store.held = [quest('A', 'before'), quest('B', 'b')];
  store.broken = 'read';
  const window = windowOn(store);
  expect(window.act(quest('A', 'x'))).toMatchObject({
    opened: [quest('A', 'x')],
    failure: { warning: "not saved: quests can't be read" },
  });
  expect(store.held).toHaveLength(2);

  store.broken = undefined;
  expect(window.act()).toEqual({
    opened: [quest('A', 'before', 'x'), quest('B', 'b')],
  });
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
  store.held = [quest('B', 'b')];
  expect(window.act()).toEqual({
    opened: [quest('A', 'x'), quest('B', 'b')],
  });
  expect(store.held).toEqual(window.shown());
});

it('saves the whole list again when the stored one is gone', () => {
  const store = memoryStore();
  const window = windowOn(store);
  window.act(quest('A', 'x'));
  store.held = undefined;
  window.act(quest('B', 'b'));
  expect(store.held).toEqual([quest('B', 'b'), quest('A', 'x')]);
});
