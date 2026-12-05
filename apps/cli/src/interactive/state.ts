// The interactive mode's pure reducer: all of its behaviour, over the catalog and with no
// terminal. The adapter draws a State and turns keys into Actions; nothing here draws or reads
// keys, so the behaviour is tested directly and survives a change of terminal library.
import { itemWays } from '@r0cksolid/emerald-core';
import type { ItemCatalog, SearchRow } from '@r0cksolid/emerald-core';
import { pageOf, rowItems, sectionsOf } from './pages.ts';
import type { Page } from './pages.ts';
import { parentKey, questOf, toggle, visibleRows } from './quest.ts';
import type { Node, Quest } from './quest.ts';

/** How many search rows the palette asks for; a person narrows them by typing. */
const SEARCH_ROWS = 40;
/** How many recent quests the palette keeps. */
const RECENT = 8;
/** What the palette suggests before anything is typed, after the recent quests. */
const SUGGESTIONS = [
  'terminator',
  'hyperion',
  'aspect of the end',
  'juju shortbow',
];

/** A family member, as the core's search answers it. */
type Member = Extract<SearchRow, { kind: 'family' }>['members'][number];

/**
 * A palette row: one item, mob or NPC, or a family whose variant ←/→ picks. `recent` is
 * the count a recent quest was started with.
 */
export type Entry =
  | { readonly kind: 'item'; readonly id: string; readonly recent?: number }
  | {
      readonly kind: 'family';
      readonly members: readonly Member[];
      readonly selected: number;
    };

/** The palette: what was typed, its rows and the selected one. */
export type Palette = {
  readonly text: string;
  readonly entries: readonly Entry[];
  readonly selected: number;
};

/**
 * A page on screen, with its selected row of the page's tables in order, and how many
 * lines down its tables are scrolled, as the last frame drew them.
 */
export type PageScreen = Page & {
  readonly cursor: number;
  readonly scroll: number;
};

/** What fills the window under the palette and the ways overlay. */
export type Screen =
  /** Nothing opened yet: the palette sits over a splash. */
  | { readonly kind: 'home' }
  | {
      readonly kind: 'quest';
      readonly quest: Quest;
      readonly done: ReadonlySet<string>;
      readonly folded: ReadonlySet<string>;
      /** The selected row of the visible tree. */
      readonly cursor: number;
      /** How many rows down the tree is scrolled, as the last frame drew it. */
      readonly scroll: number;
    }
  | PageScreen;

/**
 * How many cursor rows one page moves up and down. Both are the rows the window holds,
 * unless that would land on a window that leaves a row between it and this one undrawn.
 */
export type PageSize = { readonly up: number; readonly down: number };

/**
 * How far a page of each list moves, as the last frame drew it: by the rows the quest
 * tree's window holds, the table rows in a page's window (not their rules, titles or
 * blank lines, and never past a row the next window would not reach), the entries the
 * palette's window holds, and the ways overlay's content lines. A list the frame did
 * not draw has none.
 */
export type PageSizes = {
  readonly screen: PageSize | undefined;
  readonly palette: PageSize | undefined;
  readonly ways: PageSize | undefined;
};

/**
 * What a drawn frame reports back: how far the screen's list and the ways overlay ended
 * up scrolled, each kept within its content, and the page size of each list it drew. The
 * screen's scroll is in the view's own unit for that list, a page's body lines or a
 * quest's tree rows, so the reducer only stores it and hands it back; the ways overlay's
 * scroll is in its content lines, as its page size is, so the reducer moves it.
 */
export type Viewed = {
  readonly scroll: number;
  readonly waysScroll: number;
  readonly pageSizes: PageSizes;
};

/** What the last action did, shown until the next one. */
export type Flash =
  | { readonly kind: 'accepted'; readonly item: string; readonly count: number }
  | {
      readonly kind: 'ticked';
      readonly node: Node;
      /** The parent whose inputs are now all done. */
      readonly ready?: string;
    }
  | { readonly kind: 'unticked'; readonly node: Node }
  | { readonly kind: 'complete' };

/** Everything the interactive mode shows and remembers; the reducer's only input. */
export type State = {
  readonly screen: Screen;
  /** The screens Esc goes back to, latest last, each as it was left. */
  readonly history: readonly Screen[];
  readonly palette?: Palette | undefined;
  /**
   * The ways overlay: the tree node whose ways it shows, and how many lines down it is
   * scrolled. The view clamps the scroll to the overlay's length, which is layout, and the
   * clamped scroll comes back in the `viewed` action.
   */
  readonly ways?: { readonly node: Node; readonly scroll: number } | undefined;
  readonly flash?: Flash | undefined;
  /**
   * The page sizes the last frame reported, which PgUp and PgDn move by. Any other action
   * clears them, since they describe the frame before it; the next frame reports new ones.
   */
  readonly pageSizes?: PageSizes | undefined;
  readonly recent: readonly { readonly id: string; readonly count: number }[];
  readonly quit: boolean;
};

/** What the user did, as the adapter reads it from a key, or what a drawn frame reported. */
export type Action =
  /**
   * Typed or pasted text, each character going to the surface it reaches. In the palette
   * it extends the query; elsewhere a key is a shortcut: space or `x` ticks, `j` `k` `h`
   * `l` move, `g` `G` jump to an end, `c` and `e` fold and unfold the tree, `/` searches
   * and `q` quits.
   */
  | { readonly type: 'type'; readonly text: string }
  /** Deletes the query's last character, its last word, or all of it. */
  | { readonly type: 'erase'; readonly what: 'character' | 'word' | 'all' }
  /** Moves the selection, stopping at either end. */
  | { readonly type: 'move'; readonly by: number }
  /** Moves the selection to the first or last row. */
  | { readonly type: 'jump'; readonly to: 'first' | 'last' }
  /**
   * Left or right: picks a family's variant in the palette or a mob's variant on its
   * page, and folds or unfolds the tree.
   */
  | { readonly type: 'side'; readonly by: -1 | 1 }
  /** Opens the selection: a palette row, a tree node's ways, or a page row's quest. */
  | { readonly type: 'open' }
  /** Closes the overlay on top, or returns to the previous screen as it was left. */
  | { readonly type: 'back' }
  /** Opens the palette, empty. */
  | { readonly type: 'search' }
  | { readonly type: 'quit' }
  /** PgUp or PgDn: moves the surface in front by the page size the last frame reported. */
  | { readonly type: 'page'; readonly by: -1 | 1 }
  /**
   * Not the user's: the adapter sends it after drawing each frame, so the state keeps
   * where the frame scrolled its lists and how many rows a page of each holds.
   */
  | { readonly type: 'viewed'; readonly frame: Viewed }
  /**
   * What the terminal reports when its size changed since the last frame: that frame's
   * page sizes no longer hold, though the next frame has not reported new ones.
   */
  | { readonly type: 'resized' };

/**
 * The actions each surface handles: `reduce` turns a page into a move, and handles `viewed`
 * and `resized` itself.
 */
type SurfaceAction = Exclude<
  Action,
  { readonly type: 'page' | 'viewed' | 'resized' }
>;

/** `terminator x2` or `terminator ×2`: the query and how many to plan for. */
export function parseQuery(text: string): {
  readonly query: string;
  readonly count: number;
} {
  const match = /^(.*\S)\s+[x×*]\s*(\d+)\s*$/i.exec(text);
  const count = Number(match?.[2]);
  return match && count >= 1 && count <= 1_000_000
    ? { query: match[1] ?? text, count }
    : { query: text, count: 1 };
}

/** The item id a palette row opens. */
export const entryId = (entry: Entry): string =>
  entry.kind === 'item' ? entry.id : (entry.members[entry.selected]?.id ?? '');

/** A core search row as a palette row, its family preselecting the member the query named. */
const toEntry = (row: SearchRow): Entry =>
  row.kind === 'item'
    ? { kind: 'item', id: row.item.id }
    : {
        kind: 'family',
        members: row.members,
        selected: Math.max(
          0,
          row.members.findIndex((member) => member.id === row.target),
        ),
      };

function paletteFor(catalog: ItemCatalog, state: State, text: string): Palette {
  const { query } = parseQuery(text);
  const search = (words: string, limit: number) =>
    catalog.search(words, limit, 0).rows.map(toEntry);
  const entries = query.trim()
    ? search(query, SEARCH_ROWS)
    : [
        ...state.recent.map(({ id, count }): Entry => ({
          kind: 'item',
          id,
          recent: count,
        })),
        ...SUGGESTIONS.flatMap((words) => search(words, 1)),
      ].filter(
        (entry, index, all) =>
          all.findIndex((each) => entryId(each) === entryId(entry)) === index,
      );
  return { text, entries, selected: 0 };
}

/** The item ids a page's rows open, in row order; a quest's tree has rows of its own. */
const pageItems = (screen: Screen): readonly string[] =>
  screen.kind === 'home' || screen.kind === 'quest'
    ? []
    : rowItems(sectionsOf(screen));

/** How many rows the screen's cursor moves over. */
const rowCount = (screen: Screen) =>
  screen.kind === 'quest'
    ? visibleRows(screen.quest, screen.folded).length
    : pageItems(screen).length;

const clamp = (value: number, length: number) =>
  Math.max(0, Math.min(length - 1, value));

/** The screen with its cursor moved to `cursor`, kept within its rows. */
function withCursor(screen: Screen, cursor: number): Screen {
  if (screen.kind === 'home') {
    return screen;
  }
  return { ...screen, cursor: clamp(cursor, rowCount(screen)) };
}

/** Where Enter on an item leads: its mob, NPC or Greenhouse page, a no-way page, or its quest. */
export type Destination = Page['kind'] | 'quest';

/**
 * Where Enter on an item leads, which the reducer opens and the palette's hint names. A
 * Greenhouse mutation's way is its layout, so it is never a no-way item.
 */
export function destinationOf(catalog: ItemCatalog, id: string): Destination {
  const category = catalog.summaryOf(id)?.category;
  if (category === 'mob' || category === 'npc') {
    return category;
  }
  if (catalog.mutationOf(id)) {
    return 'greenhouse';
  }
  if (itemWays(catalog, id).length === 0) {
    return 'noWay';
  }
  return 'quest';
}

/** The screen an item opens, as {@link destinationOf} decides. */
function screenFor(catalog: ItemCatalog, id: string, count: number): Screen {
  const destination = destinationOf(catalog, id);
  if (destination !== 'quest') {
    return { ...pageOf(catalog, destination, id), cursor: 0, scroll: 0 };
  }
  return {
    kind: 'quest',
    quest: questOf(catalog, id, count),
    done: new Set(),
    folded: new Set(),
    cursor: 0,
    scroll: 0,
  };
}

/**
 * What Enter on the palette opens, read alike by the reducer and the palette's hint: the
 * selected row's item, where it leads, and the count to open it at. Only a quest takes a
 * count: a recent quest's when nothing is typed, otherwise the one typed after the name.
 * Undefined when no row matches.
 */
export function paletteChoice(
  catalog: ItemCatalog,
  palette: Palette,
):
  | {
      readonly id: string;
      readonly destination: Destination;
      readonly count: number;
    }
  | undefined {
  const entry = palette.entries[palette.selected];
  if (!entry) {
    return undefined;
  }
  const id = entryId(entry);
  const destination = destinationOf(catalog, id);
  if (destination !== 'quest') {
    return { id, destination, count: 1 };
  }
  const typed = palette.text.trim() !== '';
  const recent = entry.kind === 'item' && !typed ? entry.recent : undefined;
  return {
    id,
    destination,
    count: recent ?? parseQuery(palette.text).count,
  };
}

/** Opens an item over the current screen, which Esc then returns to. */
function open(
  catalog: ItemCatalog,
  state: State,
  id: string,
  count: number,
): State {
  const screen = screenFor(catalog, id, count);
  return {
    screen,
    history:
      state.screen.kind === 'home'
        ? state.history
        : [...state.history, state.screen],
    recent: [
      { id, count },
      ...state.recent.filter((each) => each.id !== id),
    ].slice(0, RECENT),
    quit: false,
    ...(screen.kind === 'quest' && {
      flash: { kind: 'accepted', item: id, count },
    }),
  };
}

/** Ticks the selected tree node, or unticks it, and says what that did. */
function tick(state: State, screen: Extract<Screen, { kind: 'quest' }>): State {
  const rows = visibleRows(screen.quest, screen.folded);
  const node = rows[screen.cursor]?.node;
  if (!node) {
    return state;
  }
  const done = toggle(screen.done, node);
  if (!done.has(node.key)) {
    const folded = new Set(screen.folded);
    folded.delete(node.key);
    return {
      ...state,
      screen: { ...screen, done, folded },
      flash: { kind: 'unticked', node },
    };
  }
  // A ticked branch folds away, and the selection moves on to the next row.
  const folded = new Set(screen.folded);
  if (node.children.length > 0) {
    folded.add(node.key);
  }
  const parent = screen.quest.nodes.find(
    (each) => each.key === parentKey(node.key),
  );
  const ready =
    parent &&
    !done.has(parent.key) &&
    parent.children.every((child) => done.has(child.key))
      ? parent.item
      : undefined;
  const after = visibleRows(screen.quest, folded);
  const at = after.findIndex((row) => row.node.key === node.key);
  return {
    ...state,
    screen: { ...screen, done, folded, cursor: clamp(at + 1, after.length) },
    flash:
      done.size === screen.quest.nodes.length
        ? { kind: 'complete' }
        : { kind: 'ticked', node, ...(ready && { ready }) },
  };
}

/**
 * The screen with `folded` as its folded set, its cursor kept on the node it was on, or on
 * that node's nearest ancestor when the new folds hide it.
 */
function refold(
  screen: Extract<Screen, { kind: 'quest' }>,
  folded: ReadonlySet<string>,
): Screen {
  const rows = visibleRows(screen.quest, folded);
  const at = (key: string | undefined): number => {
    if (key === undefined) {
      return 0;
    }
    const index = rows.findIndex((row) => row.node.key === key);
    return index < 0 ? at(parentKey(key)) : index;
  };
  const selected = visibleRows(screen.quest, screen.folded)[screen.cursor];
  return { ...screen, folded, cursor: at(selected?.node.key) };
}

/** Folds every branch below the root, keeping the selection on its top-level branch. */
const foldAll = (screen: Extract<Screen, { kind: 'quest' }>): Screen =>
  refold(
    screen,
    new Set(
      screen.quest.nodes
        .filter((node) => node.depth >= 1 && node.children.length > 0)
        .map((node) => node.key),
    ),
  );

/** Left folds a branch or steps to its parent; right unfolds it or steps into it. */
function side(screen: Extract<Screen, { kind: 'quest' }>, by: -1 | 1): Screen {
  const rows = visibleRows(screen.quest, screen.folded);
  const node = rows[screen.cursor]?.node;
  if (!node) {
    return screen;
  }
  const isFolded = screen.folded.has(node.key);
  const folded = new Set(screen.folded);
  if (by < 0) {
    if (node.children.length > 0 && !isFolded) {
      folded.add(node.key);
      return { ...screen, folded };
    }
    const up = rows.findIndex((row) => row.node.key === parentKey(node.key));
    return up < 0 ? screen : { ...screen, cursor: up };
  }
  if (isFolded) {
    folded.delete(node.key);
    return { ...screen, folded };
  }
  return node.children.length > 0
    ? { ...screen, cursor: screen.cursor + 1 }
    : screen;
}

/** One key typed on a screen with no overlay open, read as a shortcut. */
function shortcut(catalog: ItemCatalog, state: State, key: string): State {
  const { screen } = state;
  switch (key) {
    case 'q':
      return { ...state, quit: true };
    case '/':
      return reduce(catalog, state, { type: 'search' });
    case 'j':
      return reduceScreen(state, { type: 'move', by: 1 });
    case 'k':
      return reduceScreen(state, { type: 'move', by: -1 });
    case 'g':
      return reduceScreen(state, { type: 'jump', to: 'first' });
    case 'G':
      return reduceScreen(state, { type: 'jump', to: 'last' });
    case 'h':
      return reduceScreen(state, { type: 'side', by: -1 });
    case 'l':
      return reduceScreen(state, { type: 'side', by: 1 });
  }
  if (screen.kind !== 'quest') {
    return state;
  }
  switch (key) {
    case ' ':
    case 'x':
      return tick(state, screen);
    case 'c':
      return { ...state, screen: foldAll(screen) };
    case 'e':
      return { ...state, screen: refold(screen, new Set()) };
  }
  return state;
}

/** The actions that act on the screen, with no overlay open. */
function reduceScreen(state: State, action: SurfaceAction): State {
  const { screen } = state;
  switch (action.type) {
    case 'move':
      if (screen.kind === 'home') {
        return state;
      }
      return {
        ...state,
        screen: withCursor(screen, screen.cursor + action.by),
      };
    case 'jump':
      return {
        ...state,
        screen: withCursor(screen, action.to === 'first' ? 0 : Infinity),
      };
    case 'side':
      if (screen.kind === 'quest') {
        return { ...state, screen: side(screen, action.by) };
      }
      if (screen.kind === 'mob') {
        const count = screen.mob.variants.length;
        if (count < 2) {
          return state;
        }
        return {
          ...state,
          screen: {
            ...screen,
            variant: (screen.variant + action.by + count) % count,
            cursor: 0,
          },
        };
      }
      return state;
    default:
      return state;
  }
}

/** Where the interactive mode starts: the palette, empty, over the splash. */
export function initialState(catalog: ItemCatalog): State {
  const state: State = {
    screen: { kind: 'home' },
    history: [],
    recent: [],
    quit: false,
  };
  return { ...state, palette: paletteFor(catalog, state, '') };
}

/** Text without its last word and the spaces after it, as Ctrl+W deletes. */
function withoutLastWord(text: string): string {
  const trimmed = text.trimEnd();
  return trimmed.slice(0, trimmed.search(/\S+$/));
}

/** Applies an action while the palette is open. */
function reducePalette(
  catalog: ItemCatalog,
  state: State,
  palette: Palette,
  action: SurfaceAction,
): State {
  const query = (text: string) => ({
    ...state,
    palette: paletteFor(catalog, state, text),
  });
  const entry = palette.entries[palette.selected];
  switch (action.type) {
    case 'type':
      return query(palette.text + action.text);
    case 'erase': {
      const text =
        action.what === 'all'
          ? ''
          : action.what === 'word'
            ? withoutLastWord(palette.text)
            : [...palette.text].slice(0, -1).join('');
      return query(text);
    }
    case 'move':
      return {
        ...state,
        palette: {
          ...palette,
          selected: clamp(palette.selected + action.by, palette.entries.length),
        },
      };
    case 'jump':
      return {
        ...state,
        palette: {
          ...palette,
          selected:
            action.to === 'first' ? 0 : clamp(Infinity, palette.entries.length),
        },
      };
    case 'side': {
      if (entry?.kind !== 'family') {
        return state;
      }
      const selected = clamp(entry.selected + action.by, entry.members.length);
      const entries = palette.entries.map((each) =>
        each === entry ? { ...entry, selected } : each,
      );
      return { ...state, palette: { ...palette, entries } };
    }
    case 'open': {
      const choice = paletteChoice(catalog, palette);
      return choice ? open(catalog, state, choice.id, choice.count) : state;
    }
    case 'back':
      // Over the splash, the palette is all there is, so Esc only clears it.
      return state.screen.kind === 'home'
        ? query('')
        : { ...state, palette: undefined };
    case 'search':
      return query('');
    case 'quit':
      return { ...state, quit: true };
  }
}

/** The keys the ways overlay reads, as the actions they stand for. */
const WAYS_KEYS: Readonly<Record<string, SurfaceAction>> = {
  j: { type: 'move', by: 1 },
  k: { type: 'move', by: -1 },
  g: { type: 'jump', to: 'first' },
  G: { type: 'jump', to: 'last' },
  q: { type: 'back' },
};

/** Applies an action while the ways overlay is open: it scrolls, and closes. */
function reduceWays(state: State, action: SurfaceAction): State {
  const { ways } = state;
  if (!ways) {
    return state;
  }
  const scrolled = (scroll: number): State => ({
    ...state,
    ways: { ...ways, scroll: Math.max(0, scroll) },
  });
  switch (action.type) {
    case 'type': {
      const keyed = WAYS_KEYS[action.text];
      return keyed ? reduceWays(state, keyed) : state;
    }
    case 'move':
      return scrolled(ways.scroll + action.by);
    case 'jump':
      // The view clamps the end to the overlay's last page.
      return scrolled(action.to === 'first' ? 0 : Infinity);
    case 'back':
    case 'open':
      return { ...state, ways: undefined };
    default:
      return state;
  }
}

/** Stores what a frame reported: its lists' scrolls, and their page sizes. */
function viewed(state: State, frame: Viewed): State {
  const { screen, ways } = state;
  return {
    ...state,
    screen:
      screen.kind === 'home' ? screen : { ...screen, scroll: frame.scroll },
    ways: ways && { ...ways, scroll: frame.waysScroll },
    pageSizes: frame.pageSizes,
  };
}

/**
 * Reduces typed keys one at a time, until a key opens the palette, which takes the rest
 * as one action. A loop, not recursion, so a long paste cannot run out of stack.
 */
function typeKeys(
  catalog: ItemCatalog,
  state: State,
  keys: readonly string[],
): State {
  let current = state;
  for (const [index, key] of keys.entries()) {
    if (current.palette) {
      return reduce(catalog, current, {
        type: 'type',
        text: keys.slice(index).join(''),
      });
    }
    current = reduce(catalog, current, { type: 'type', text: key });
  }
  return current;
}

/**
 * Applies one action. A move past either end of a list stops at that end.
 * Outside the palette, text of several characters is reduced one character at a time, so
 * a key that opens or closes a surface sends the rest to the surface it reaches. A page
 * moves the surface in front by the page size the frame drawn since the last action
 * reported for it, or by one row when none has, as when keys arrive faster than frames
 * or the terminal was resized since;
 * a `viewed` action changes nothing else, so it keeps the flash.
 *
 * @param catalog - The item catalog the screens read.
 * @param state - The state before the action.
 * @param action - What the user did, or what a frame reported.
 * @returns The state after it.
 */
export function reduce(
  catalog: ItemCatalog,
  state: State,
  action: Action,
): State {
  if (action.type === 'viewed') {
    return viewed(state, action.frame);
  }
  if (action.type === 'resized') {
    return { ...state, pageSizes: undefined };
  }
  const next = act(catalog, state, action);
  return next.pageSizes ? { ...next, pageSizes: undefined } : next;
}

/** Applies a user's action, as {@link reduce} describes. */
function act(
  catalog: ItemCatalog,
  state: State,
  action: Exclude<Action, { readonly type: 'viewed' | 'resized' }>,
): State {
  if (action.type === 'page') {
    const list = state.palette ? 'palette' : state.ways ? 'ways' : 'screen';
    const size = state.pageSizes?.[list]?.[action.by > 0 ? 'down' : 'up'];
    return reduce(catalog, state, {
      type: 'move',
      by: action.by * Math.max(1, size ?? 1),
    });
  }
  if (action.type === 'quit') {
    return { ...state, quit: true };
  }
  if (action.type === 'search') {
    return {
      ...state,
      ways: undefined,
      palette: paletteFor(catalog, state, ''),
    };
  }
  if (state.palette) {
    return reducePalette(catalog, state, state.palette, action);
  }
  if (action.type === 'type') {
    const keys = [...action.text];
    if (keys.length > 1) {
      return typeKeys(catalog, state, keys);
    }
  }
  if (state.ways) {
    return reduceWays(state, action);
  }
  // Any key clears the flash; an action that has news sets a new one.
  const quiet: State = { ...state, flash: undefined };
  const { screen } = quiet;
  switch (action.type) {
    case 'type':
      return shortcut(catalog, quiet, action.text);
    case 'open': {
      if (screen.kind === 'quest') {
        const node = visibleRows(screen.quest, screen.folded)[screen.cursor]
          ?.node;
        return node ? { ...quiet, ways: { node, scroll: 0 } } : quiet;
      }
      const id = pageItems(screen)[screen.kind === 'home' ? 0 : screen.cursor];
      return id === undefined ? quiet : open(catalog, quiet, id, 1);
    }
    case 'back': {
      const previous = quiet.history.at(-1);
      if (!previous) {
        return { ...quiet, palette: paletteFor(catalog, quiet, '') };
      }
      return {
        ...quiet,
        screen: previous,
        history: quiet.history.slice(0, -1),
      };
    }
    default:
      return reduceScreen(quiet, action);
  }
}
