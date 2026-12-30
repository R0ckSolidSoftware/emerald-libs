import { describe, expect, it } from 'vitest';
import { catalog, SHARD, waysOf } from './fixture.test-helper.ts';
import { NO_PROGRESS } from './opened.ts';
import { plain } from './paint.test-helper.ts';
import {
  entryId,
  initialState,
  parseQuery,
  progressOf,
  reduce,
  waysOn,
} from './state.ts';
import type { Action, PageSizes, State } from './state.ts';
import { drawFrame } from './view.ts';

/** The state after a run of actions from `from`, by default the start. */
const after = (actions: Action[], from: State = initialState(catalog)) =>
  actions.reduce<State>(
    (state, action) => reduce(catalog, state, action),
    from,
  );
const type = (text: string): Action => ({ type: 'type', text });
const open: Action = { type: 'open' };
const back: Action = { type: 'back' };
const pageDown: Action = { type: 'page', by: 1 };
/** What a frame scrolled `scroll` lines down, with lists that page by these rows each way, reports. */
const viewed = (
  scroll: number,
  rows: Partial<Record<keyof PageSizes, number>> = {},
): Action => {
  const each = (list: keyof PageSizes) => {
    const size = rows[list];
    return size === undefined ? undefined : { up: size, down: size };
  };
  return {
    type: 'viewed',
    frame: {
      scroll,
      waysScroll: 0,
      tooSmall: false,
      pageSizes: {
        screen: each('screen'),
        palette: each('palette'),
        ways: undefined,
      },
    },
  };
};

/** The items ticked on the quest on screen. */
const ticks = (state: State) =>
  state.screen.kind === 'quest'
    ? [...progressOf(state, state.screen.quest).done]
    : undefined;
/** The counts entered on the quest on screen, by item. */
const counts = (state: State) =>
  state.screen.kind === 'quest'
    ? Object.fromEntries(progressOf(state, state.screen.quest).counts)
    : undefined;

describe('the palette', () => {
  it('opens over the splash, then leads with recent quests at the count they were started with', () => {
    const start = initialState(catalog);
    expect(start.screen.kind).toBe('home');
    expect(start.palette?.text).toBe('');

    const twice = after([
      type('refined diamond x3'),
      open,
      { type: 'search' },
      type('tiger'),
      open,
      { type: 'search' },
      type('refined diamond x3'),
      open,
      { type: 'search' },
    ]);
    // Once each, latest first.
    expect(twice.palette?.entries.slice(0, 2)).toEqual([
      { kind: 'item', id: 'REFINED_DIAMOND', recent: 3 },
      { kind: 'item', id: 'TIGER;0', recent: 1 },
    ]);
    expect(after([open], twice).screen).toMatchObject({
      quest: { item: 'REFINED_DIAMOND', count: 3 },
    });
  });

  it("ranks rows as the core's search does, a family as one row whose variant ←/→ picks", () => {
    const tiger = after([type('tiger')]);
    expect(tiger.palette?.entries).toHaveLength(
      catalog.search('tiger', 40, 0).rows.length,
    );
    const [family] = tiger.palette?.entries ?? [];
    expect(family).toMatchObject({ kind: 'family', selected: 0 });

    const picked = after(
      [
        { type: 'side', by: 1 },
        { type: 'side', by: 1 },
      ],
      tiger,
    );
    const [entry] = picked.palette?.entries ?? [];
    expect(entry && entryId(entry)).toBe('TIGER;2');
    expect(after([open], picked).screen).toMatchObject({
      kind: 'quest',
      quest: { item: 'TIGER;2', count: 1 },
    });
  });

  it('plans for a count typed after the name, and types q rather than quitting', () => {
    expect(parseQuery('terminator x2')).toEqual({
      query: 'terminator',
      count: 2,
    });
    expect(parseQuery('tiger ×0')).toEqual({
      query: 'tiger ×0',
      count: undefined,
    });

    const state = after([type('refined diamond x3'), open]);
    expect(state.screen).toMatchObject({ quest: { count: 3 } });
    expect(state.flash).toEqual({
      kind: 'opened',
      item: 'REFINED_DIAMOND',
      count: 3,
    });
    expect(after([type('q')]).quit).toBe(false);
  });

  it('pages by the number of entries the last frame showed', () => {
    const shown = viewed(0, { palette: 4 });
    const paged = after([type('a'), shown, pageDown]);
    expect(paged.palette?.selected).toBe(4);
    expect(
      after([shown, { type: 'page', by: -1 }], paged).palette?.selected,
    ).toBe(0);
  });

  it('pages one row when no frame has reported since the last action', () => {
    // Keys that arrive together reach the reducer before the frame between them.
    const paged = after([
      type('a'),
      viewed(0, { palette: 4 }),
      pageDown,
      pageDown,
    ]);
    expect(paged.palette?.selected).toBe(5);
  });

  it('pages down and up each by the size the frame reported for that direction', () => {
    const sized: Action = {
      type: 'viewed',
      frame: {
        scroll: 0,
        waysScroll: 0,
        tooSmall: false,
        pageSizes: {
          screen: undefined,
          palette: { up: 3, down: 1 },
          ways: undefined,
        },
      },
    };
    const down = after([type('a'), sized, pageDown, sized, pageDown]);
    expect(down.palette?.selected).toBe(2);
    expect(
      after([sized, { type: 'page', by: -1 }], down).palette?.selected,
    ).toBe(0);
  });

  it('clears on Esc over the splash, and closes over a screen', () => {
    expect(after([type('tiger'), back]).palette?.text).toBe('');
    const quest = after([type('tiger'), open]);
    const searching = after([{ type: 'search' }, type('dia')], quest);
    expect(after([back], searching)).toMatchObject({
      palette: undefined,
      screen: quest.screen,
    });
  });
});

describe('a quest', () => {
  const quest = after([
    type('tiger'),
    { type: 'side', by: 1 },
    { type: 'side', by: 1 },
    { type: 'side', by: 1 },
    { type: 'side', by: 1 },
    open,
  ]);

  // The checklist reads Raw Chicken, Enchanted Raw Chicken, then Tiger 0 to 4.
  it('ticks the selected row off and moves on, naming a step it readies', () => {
    const ticked = after([type(' ')], quest);
    expect(ticked.screen).toMatchObject({ cursor: 1 });
    expect(ticked.flash).toMatchObject({
      kind: 'ticked',
      row: { item: 'RAW_CHICKEN' },
      ready: 'TIGER;0',
    });
    // The quest's own item covers every row, so ticking it completes the quest.
    expect(after([type('G'), type('x')], ticked).flash).toEqual({
      kind: 'complete',
    });
  });

  it('unticks a ticked row, leaving the others ticked', () => {
    const unticked = after([type('xxk'), type('x')], quest);
    expect(unticked.flash).toMatchObject({
      kind: 'unticked',
      row: { item: 'ENCHANTED_RAW_CHICKEN' },
    });
    expect(ticks(unticked)).toEqual(['RAW_CHICKEN']);
  });

  it('pages by the rows the last frame showed, which keeps the flash', () => {
    const shown = after([viewed(0, { screen: 3 })], quest);
    expect(shown.flash).toEqual(quest.flash);
    expect(after([pageDown], shown).screen).toMatchObject({ cursor: 3 });
  });

  it('opens the palette on Esc with nothing behind it, and quits on q', () => {
    expect(after([back], quest).palette?.text).toBe('');
    expect(after([type('q')], quest).quit).toBe(true);
  });

  it('sends each character of one typed action to the surface it reaches', () => {
    const keyByKey = (text: string, from: State) =>
      after([...text].map(type), from);
    const searched = after([type('/quartz')], quest);
    expect(searched).toEqual(keyByKey('/quartz', quest));
    expect(searched).toMatchObject({
      palette: { text: 'quartz' },
      quit: false,
    });

    const ways = after([open], quest);
    expect(after([type('qj')], ways)).toEqual(keyByKey('qj', ways));
  });

  it('takes a long paste without running out of stack', () => {
    const unbound = 'z'.repeat(20_000);
    expect(after([type(unbound)], quest).screen).toEqual(quest.screen);
    expect(after([type(`${unbound}/quartz`)], quest).palette?.text).toBe(
      'quartz',
    );
  });
});

describe("a row's number field", () => {
  const erase: Action = { type: 'erase', what: 'character' };
  // The checklist reads 128 Raw Chicken, 1,024 Enchanted Raw Chicken, then Tiger 0 to 4.
  const quest = after([
    type('tiger'),
    ...Array<Action>(4).fill({ type: 'side', by: 1 }),
    open,
  ]);
  const counted = after([type('1,00'), open], quest);

  it('saves the number typed on Enter, in place of the one before it', () => {
    expect(counts(counted)).toEqual({ RAW_CHICKEN: 100 });
    expect(counted.screen).toMatchObject({ cursor: 0 });
    expect(counted.flash).toMatchObject({ kind: 'counted', count: 100 });
    expect(counts(after([type('57'), erase, open], counted))).toEqual({
      RAW_CHICKEN: 5,
    });
    expect(counts(after([type('0'), open], counted))).toEqual({});
  });

  it('drops the number on Esc or once erased, and saves it on a key that moves or searches', () => {
    for (const drop of [[back], [erase, open]]) {
      expect(counts(after([type('7'), ...drop], counted))).toEqual({
        RAW_CHICKEN: 100,
      });
    }
    const moved = after([type('7'), { type: 'move', by: 1 }], counted);
    expect(counts(moved)).toEqual({ RAW_CHICKEN: 7 });
    expect(moved.screen).toMatchObject({ cursor: 1 });
    const searched = after([type('7'), { type: 'search' }], counted);
    expect(searched.palette?.text).toBe('');
    expect(counts(searched)).toEqual({ RAW_CHICKEN: 7 });
  });

  it('takes letters as no shortcut while it is open', () => {
    const typed = after([type('0.05kqxr')], counted);
    expect(typed.quit).toBe(false);
    expect(typed.screen).toMatchObject({ field: { text: '0.05k' } });
    expect(counts(after([open], typed))).toEqual({ RAW_CHICKEN: 50 });
  });

  it('ticks the row at its full count, which unticking clears', () => {
    const full = after([type('500'), open], counted);
    expect(ticks(full)).toEqual(['RAW_CHICKEN']);
    expect(full.screen).toMatchObject({ cursor: 1 });
    expect(full.flash).toMatchObject({ kind: 'ticked', ready: 'TIGER;0' });
    const unticked = after([type('kx')], full);
    expect([ticks(unticked), counts(unticked)]).toEqual([[], {}]);
  });

  it('keeps the count under a tick, and unticks a row given fewer than it needs', () => {
    const ticked = after([type('x')], counted);
    expect(ticks(ticked)).toEqual(['RAW_CHICKEN']);
    const unticked = after([type('kx')], ticked);
    expect([ticks(unticked), counts(unticked)]).toEqual([
      [],
      { RAW_CHICKEN: 100 },
    ]);
    const fewer = after([type('k9'), open], ticked);
    expect([ticks(fewer), counts(fewer)]).toEqual([[], { RAW_CHICKEN: 9 }]);
  });

  it('puts a quest in progress, which starting over clears', () => {
    const others = Array.from({ length: 12 }, (_, index): Action[] => [
      { type: 'search' },
      type(`refined diamond x${index + 2}`),
      open,
    ]).flat();
    const listed = after([...others, { type: 'search' }], counted).palette;
    expect(listed?.entries).toContainEqual({
      kind: 'item',
      id: 'TIGER;4',
      recent: 1,
    });
    expect(counts(after([type('r'), open], counted))).toEqual({});
  });
});

describe('a quest opened before', () => {
  const search: Action = { type: 'search' };
  const ticked = after([type('refined diamond'), open, type('x')]);
  const first = ticks(ticked) ?? [];

  it('resumes with its ticks, which its older copy behind Esc shares', () => {
    expect(first).toHaveLength(1);
    const resumed = after([search, open], ticked);
    expect(ticks(resumed)).toEqual(first);
    const further = after([type('jx')], resumed);
    expect(ticks(further)).toHaveLength(2);
    expect(ticks(after([back], further))).toEqual(ticks(further));
  });

  it('is apart from the same item at another count, and a bare name resumes the one in progress', () => {
    const untouched = after([search, type('refined diamond x2'), open], ticked);
    expect(ticks(untouched)).toEqual([]);
    const twice = after([type('x')], untouched);
    const once = after([search, type('refined diamond x1'), open], twice);
    expect(once.screen).toMatchObject({ quest: { count: 1 } });
    expect(ticks(once)).toEqual(first);
    // The ×3 opened last has no ticks, so the latest in progress is the ×2.
    const third = after([search, type('refined diamond x3'), open], twice);
    expect(
      after([search, type('refined diamond'), open], third).screen,
    ).toMatchObject({ quest: { count: 2 } });
  });

  it('starts over only when Enter follows r', () => {
    const asked = after([type('r')], ticked);
    expect(ticks(asked)).toEqual(first);
    // Esc cancels and does nothing else; the palette and any other key cancel too.
    expect(after([back], asked)).toEqual({ ...ticked, flash: undefined });
    for (const cancel of [[back], [search, back], [type('j')]]) {
      expect(ticks(after([...cancel, open], asked))).toEqual(first);
    }
    const restarted = after([open], asked);
    expect(ticks(restarted)).toEqual([]);
    // With nothing ticked there is nothing to ask.
    expect(after([type('r')], restarted).flash).toBeUndefined();
  });

  it('resumes the count with ticks still in its plan, unless another is typed', () => {
    const outdated = {
      id: 'REFINED_DIAMOND',
      count: 2,
      done: new Set(['GONE']),
      counts: new Map(),
    };
    const current = {
      id: 'REFINED_DIAMOND',
      count: 3,
      done: new Set(first),
      counts: new Map(),
    };
    const start = initialState(catalog, [outdated, current]);
    const resumed = after([type('refined diamond'), open], start);
    expect(resumed.screen).toMatchObject({ quest: { count: 3 } });
    expect(ticks(resumed)).toEqual(first);
    expect(
      after([type('refined diamond x2'), open], start).screen,
    ).toMatchObject({ quest: { count: 2 } });
    // Zealot's second drop is a Refined Diamond.
    const dropped = after([type('zealot'), open, type('j')], start);
    expect(after([open], dropped).screen).toMatchObject({
      quest: { item: 'REFINED_DIAMOND', count: 3 },
    });
  });

  /** That many more opened after a quest, without ticking them. */
  const opening = (length: number) =>
    Array.from({ length }, (_, index) => [
      search,
      type(`refined diamond x${index + 2}`),
      open,
    ]).flat();

  it('stays listed while in progress, with the latest eight of the rest', () => {
    const before = after(
      [...opening(12), search],
      ticked,
    ).palette?.entries.filter(
      (entry) => entry.kind === 'item' && entry.recent !== undefined,
    );
    expect(before).toHaveLength(9);
    expect(before?.at(-1)).toMatchObject({ recent: 1 });
  });

  it('is still complete when Esc comes back to it, however many were opened since', () => {
    const complete = after([type('Gx')], ticked);
    const returned = after(
      Array.from({ length: 150 }, () => back),
      after(opening(150), complete),
    );
    expect(returned.screen).toMatchObject({ quest: { count: 1 } });
    expect(ticks(returned)).toEqual(ticks(complete));
  });

  it('drops a saved tick whose item left the plan, and lists no item the catalog lacks', () => {
    const start = initialState(catalog, [
      { ...NO_PROGRESS, id: 'GONE', count: 1, done: new Set(['GONE_TOO']) },
      {
        id: 'REFINED_DIAMOND',
        count: 1,
        done: new Set(['GONE']),
        // As many as the plan needs now is a tick.
        counts: new Map([
          ['GONE', 1],
          ...first.map((item): [string, number] => [item, Infinity]),
        ]),
      },
    ]);
    expect(start.palette?.entries[0]).toMatchObject({ id: 'REFINED_DIAMOND' });
    const resumed = after([open], start);
    expect(ticks(resumed)).toEqual(first);
    expect(counts(resumed)).toEqual({});
    expect(resumed.opened.map(({ id }) => id)).toEqual([
      'REFINED_DIAMOND',
      'GONE',
    ]);
  });

  it('keeps its ticks and counts when its item now opens a page, listed once', () => {
    const saved = (count: number) => ({
      id: 'ENCHANTED_RAW_CHICKEN',
      count,
      done: new Set(['RAW_CHICKEN']),
      counts: new Map([['DIAMOND', count]]),
    });
    const start = initialState(catalog, [saved(2), saved(1)]);
    expect(
      start.palette?.entries.filter(
        (entry) => entryId(entry) === 'ENCHANTED_RAW_CHICKEN',
      ),
    ).toHaveLength(1);
    const page = after([open], start);
    expect(page.screen.kind).toBe('noWay');
    expect(page.opened).toEqual([saved(1), saved(2)]);
  });
});

describe('the ways overlay', () => {
  const pick: Action = { type: 'side', by: 1 };
  /** The ways of the quest's own item, its last row. */
  const own = (query: string) =>
    waysOf(catalog, query, (row) => row.usedBy.length === 0);

  it('opens the mob a row names on the drop table it names, and Esc returns to that row', () => {
    // Emerald drops from Zealot, then from Zealot (Special).
    const ways = after([type('j')], own('emerald'));
    const mob = after([open], ways);
    expect(mob.screen).toMatchObject({
      kind: 'mob',
      mob: { id: 'ZEALOT_MONSTER' },
      variant: 1,
    });
    expect(after([back], mob).screen).toEqual(ways.screen);
    expect(waysOn(after([back, back], mob).screen)).toBeUndefined();
  });

  it('picks among the things a row names, first again on another row', () => {
    // A fusion option names two shards.
    const second = after([type('j'), pick, pick], own('grove shard'));
    expect(waysOn(second.screen)).toMatchObject({ cursor: 1, pick: 1 });
    const opened = after([open], second);
    expect(opened.history).toEqual([second.screen]);
    expect(opened.opened[0]?.id).toBe('ATTRIBUTE_SHARD_INFILTRATION;1');
    expect(waysOn(after([type('j')], second).screen)).toMatchObject({
      cursor: 2,
      pick: 0,
    });
  });

  it('stays open on Enter over a row that leads nowhere', () => {
    // Refined Diamond's first way is a drop from a mob with no page in the fixture.
    const ways = own('refined diamond');
    expect(after([open], ways)).toEqual(ways);
  });

  it('resumes the quest in progress of an item a row names', () => {
    const ticked = after([type('diamonite x2'), open, type('x')]);
    const used = after(
      [{ type: 'search' }, type('emerald'), open, open, type('G'), open],
      ticked,
    );
    expect(used.screen).toMatchObject({
      quest: { item: 'DIAMONITE', count: 2 },
    });
  });

  it('draws every line of its content on the way down and back, by rows and by pages', () => {
    const size = { width: 40, height: 15 };
    const step = (state: State, action: Action) => {
      const next = reduce(catalog, state, action);
      const frame = drawFrame(catalog, next, size, plain);
      return reduce(catalog, next, { type: 'viewed', frame });
    };
    // Lines the title border says are in view, such as ` 3–9 of 18 `.
    const range = (state: State) =>
      drawFrame(catalog, state, size, plain)
        .lines.join('')
        .match(/ (\d+)–(\d+) of (\d+) /)
        ?.slice(1)
        .map(Number) ?? [0, 0, 0];
    // Long lines, such as Refined Diamond's, make rows of uneven heights.
    for (const query of ['refined diamond', 'grove shard', 'emerald']) {
      const start = step(own(query), { type: 'jump', to: 'first' });
      for (const forward of [{ type: 'move', by: 1 }, pageDown] as const) {
        const backward: Action = { ...forward, by: -1 };
        let state = start;
        for (const action of [forward, backward]) {
          const seen = new Set<number>();
          let total = 0;
          for (let key = 0; key < 60; key += 1) {
            const [first = 0, last = 0, of = 0] = range(state);
            for (let line = first; line <= last; line += 1) {
              seen.add(line);
            }
            total = of;
            state = step(state, action);
          }
          expect(total, query).toBeGreaterThan(7);
          expect(seen.size, `${query} by ${action.type} ${action.by}`).toBe(
            total,
          );
        }
      }
    }
  });
});

describe('pages', () => {
  it("opens a mob's page, whose ← → step through its variants", () => {
    const mob = after([type('zealot'), open]);
    expect(mob.screen).toMatchObject({ kind: 'mob', variant: 0 });
    expect(after([{ type: 'side', by: 1 }], mob).screen).toMatchObject({
      variant: 1,
    });
    expect(after([{ type: 'side', by: -1 }], mob).screen).toMatchObject({
      variant: 1,
    });
  });

  it("opens a row's quest, and Esc returns to the page as it was left", () => {
    const mob = after([type('zealot'), open, type('G'), viewed(3)]);
    // Three drops, then the shard's two hunting methods, scrolled as the frame left them.
    expect(mob.screen).toMatchObject({ cursor: 4, scroll: 3 });
    const shard = after([open], mob);
    expect(shard.screen).toMatchObject({
      kind: 'quest',
      quest: { item: SHARD },
    });
    expect(after([back], shard).screen).toEqual(mob.screen);
  });

  it('keeps a drawn window where it was as the cursor moves inside it, and on Esc', () => {
    const size = { width: 80, height: 16 };
    const line = (state: State) =>
      drawFrame(catalog, state, size, plain).selectedLine ?? -1;
    // Each action, then the frame it draws reported back, as the adapter runs them.
    const drawn = (actions: Action[], from = initialState(catalog)) =>
      actions.reduce((state, action) => {
        const next = reduce(catalog, state, action);
        const frame = drawFrame(catalog, next, size, plain);
        return reduce(catalog, next, { type: 'viewed', frame });
      }, from);
    const end = drawn([type('zealot'), open, type('G')]);
    const up = drawn([type('k')], end);
    expect(line(up)).toBe(line(end) - 1);
    expect(line(drawn([open, back], up))).toBe(line(up));
  });

  it('pages by the rows the last frame showed', () => {
    const mob = after([type('zealot'), open, viewed(0, { screen: 2 })]);
    expect(after([pageDown], mob).screen).toMatchObject({ cursor: 2 });
  });

  it("opens an NPC's page, and a page for an item no way is known for", () => {
    expect(after([type('mine merchant'), open]).screen).toMatchObject({
      kind: 'npc',
      npc: {
        offers: [
          { output: 'DIAMONITE' },
          { output: 'ENCHANTED_DIAMOND_BLOCK' },
        ],
      },
    });
    expect(after([type('enchanted raw chicken'), open]).screen).toMatchObject({
      kind: 'noWay',
      page: { uses: [{ output: 'TIGER;4' }] },
    });
  });

  it("opens a mutation's Greenhouse page, whose plant rows open their own screens", () => {
    const duskbloom = after([type('duskbloom'), open]);
    expect(duskbloom.screen).toMatchObject({
      kind: 'greenhouse',
      greenhouse: { id: 'DUSKBLOOM', answer: { kind: 'layout' } },
    });
    // Its rows are its plants in requirement order: Moonflower, then Shadevine.
    const shadevine = after([{ type: 'move', by: 1 }, open], duskbloom);
    expect(shadevine.screen).toMatchObject({
      kind: 'greenhouse',
      greenhouse: { id: 'SHADEVINE' },
    });
    expect(after([back], shadevine).screen).toEqual(
      after([{ type: 'move', by: 1 }], duskbloom).screen,
    );
    expect(after([open], duskbloom).screen).toMatchObject({
      kind: 'noWay',
      page: { id: 'MOONFLOWER' },
    });
  });

  it("states a special mutation's rule on its page", () => {
    expect(after([type('lonelily'), open]).screen).toMatchObject({
      kind: 'greenhouse',
      greenhouse: {
        id: 'LONELILY',
        answer: { kind: 'special', rule: 'emptyRing' },
      },
    });
  });
});
