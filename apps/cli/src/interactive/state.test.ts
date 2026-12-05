import { describe, expect, it } from 'vitest';
import { catalog, SHARD } from './fixture.test-helper.ts';
import { plain } from './paint.test-helper.ts';
import { visibleRows } from './quest.ts';
import { entryId, initialState, parseQuery, reduce } from './state.ts';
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
      pageSizes: {
        screen: each('screen'),
        palette: each('palette'),
        ways: each('ways'),
      },
    },
  };
};

/** The id of the selected tree row of a quest screen. */
const selectedItem = (state: State) =>
  state.screen.kind === 'quest'
    ? visibleRows(state.screen.quest, state.screen.folded)[state.screen.cursor]
        ?.node.item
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
    expect(parseQuery('tiger ×0')).toEqual({ query: 'tiger ×0', count: 1 });

    const state = after([type('refined diamond x3'), open]);
    expect(state.screen).toMatchObject({ quest: { count: 3 } });
    expect(state.flash).toEqual({
      kind: 'accepted',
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

  it('ticks the selected node off, folding its branch and moving on', () => {
    const ticked = after([type('j'), type(' ')], quest);
    expect(ticked.screen).toMatchObject({ cursor: 2 });
    expect(selectedItem(ticked)).toBe('ENCHANTED_RAW_CHICKEN');
    expect(ticked.flash).toMatchObject({
      kind: 'ticked',
      node: { item: 'TIGER;3' },
    });
    // Ticking the last input readies the root, and then the root completes the quest.
    const ready = after([type('x')], ticked);
    expect(ready.flash).toMatchObject({ ready: 'TIGER;4' });
    expect(after([type('g'), type('x')], ready).flash).toEqual({
      kind: 'complete',
    });
  });

  it('folds with ←, steps to a parent, and folds every branch with c', () => {
    const folded = after([type('j'), { type: 'side', by: -1 }], quest);
    expect(folded.screen).toMatchObject({ cursor: 1 });
    expect(
      folded.screen.kind === 'quest' &&
        visibleRows(folded.screen.quest, folded.screen.folded).length,
    ).toBe(3);
    expect(selectedItem(after([type('jjj'), type('c')], quest))).toBe(
      'TIGER;3',
    );
  });

  it('keeps the selected node when e unfolds every branch', () => {
    const folded = after([type('c'), type('G')], quest);
    expect(selectedItem(folded)).toBe('ENCHANTED_RAW_CHICKEN');
    expect(selectedItem(after([type('e')], folded))).toBe(
      'ENCHANTED_RAW_CHICKEN',
    );
  });

  it('pages by the rows the last frame showed, which keeps the flash', () => {
    const shown = after([viewed(0, { screen: 3 })], quest);
    expect(shown.flash).toEqual(quest.flash);
    expect(after([pageDown], shown).screen).toMatchObject({ cursor: 3 });
  });

  it('pages the ways overlay by its page size, and stores the end the frame clamped', () => {
    const ways = after([open, viewed(0, { ways: 5 }), pageDown], quest);
    expect(ways.ways?.scroll).toBe(5);
    const end = after([type('G')], ways);
    const frame = drawFrame(catalog, end, { width: 80, height: 15 }, plain);
    const stored = after([{ type: 'viewed', frame }], end).ways?.scroll;
    expect(stored).toBe(frame.waysScroll);
    expect(Number.isFinite(stored)).toBe(true);
  });

  it("shows the selected node's ways in an overlay that scrolls, and Enter or Esc closes", () => {
    const ways = after([open], quest);
    expect(ways.ways).toMatchObject({ node: { item: 'TIGER;4' }, scroll: 0 });
    // Arrows and j/k scroll it, never above its top, and leave the tree as it was.
    const scrolled = after(
      [type('jj'), { type: 'move', by: 3 }, type('k')],
      ways,
    );
    expect(scrolled.ways?.scroll).toBe(4);
    expect(scrolled.screen).toBe(ways.screen);
    expect(after([type('g'), type('k')], scrolled).ways?.scroll).toBe(0);
    expect(after([back], ways).ways).toBeUndefined();
    expect(after([open], ways).ways).toBeUndefined();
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
