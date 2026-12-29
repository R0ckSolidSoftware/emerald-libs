// The interactive mode's pure reducer: all of its behaviour, over the catalog and with no
// terminal. The adapter draws a State and turns keys into Actions; nothing here draws or reads
// keys, so the behaviour is tested directly and survives a change of terminal library.
import { itemWays } from '@r0cksolid/emerald-core';
import type { ItemCatalog, SearchRow } from '@r0cksolid/emerald-core';
import type { Target } from '../format-ways.ts';
import { pageOf, rowItems, sectionsOf } from './pages.ts';
import type { Page } from './pages.ts';
import { findOpened, MAX_COUNT, remember, resumedCount } from './opened.ts';
import type { Opened } from './opened.ts';
import { questOf, remaining } from './quest.ts';
import type { Quest, Row } from './quest.ts';
import { rowTargets } from './ways.ts';

/** How many search rows the palette asks for; a person narrows them by typing. */
const SEARCH_ROWS = 40;
/** What the palette suggests before anything is typed, after what was opened before. */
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
 * the count of one opened before, listed when nothing is typed.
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

/** The ways overlay over a quest: the ways of one of its checklist's rows. */
export type Ways = {
  readonly row: Row;
  /** The selected row of the overlay, one of {@link rowTargets}. */
  readonly cursor: number;
  /** Which of the things the selected row names Enter opens. */
  readonly pick: number;
  /** How many lines down it is scrolled, as the last frame drew it. */
  readonly scroll: number;
};

/** What fills the window under the palette. */
export type Screen =
  /** Nothing opened yet: the palette sits over a splash. */
  | { readonly kind: 'home' }
  | {
      readonly kind: 'quest';
      /** What it gets; {@link doneOf} answers its ticks. */
      readonly quest: Quest;
      /** The selected row of the checklist. */
      readonly cursor: number;
      /** How many lines down the checklist is scrolled, as the last frame drew it. */
      readonly scroll: number;
      readonly ways?: Ways | undefined;
    }
  | PageScreen;

type QuestScreen = Extract<Screen, { readonly kind: 'quest' }>;

/** The ways overlay over a screen, if one is open. */
export const waysOn = (screen: Screen): Ways | undefined =>
  screen.kind === 'quest' ? screen.ways : undefined;

/**
 * How many cursor rows one page moves up and down. Both are the rows the window holds,
 * unless that would land on a window that leaves a row between it and this one undrawn.
 */
export type PageSize = { readonly up: number; readonly down: number };

/**
 * How far a page of each list moves, as the last frame drew it: by the rows the quest
 * checklist's window holds, the table rows in a page's window (not their rules, titles or
 * blank lines, and never past a row the next window would not reach), the entries the
 * palette's window holds, and the ways overlay's rows that a window's worth of lines
 * reaches. A list the frame did not draw has none.
 */
export type PageSizes = {
  readonly screen: PageSize | undefined;
  readonly palette: PageSize | undefined;
  readonly ways:
    | (PageSize & {
        /**
         * How many lines of the selected row, with the headings that lead up to it, are out
         * of the window each way. A move towards them scrolls by lines instead of rows, and
         * the page size that way is then the window's lines.
         */
        readonly hidden: PageSize;
      })
    | undefined;
};

/**
 * What a drawn frame reports back: how far the screen's list and the ways overlay ended
 * up scrolled, each kept within its content, and the page size of each list it drew. The
 * screen's scroll is in the view's own unit for that list, a page's body lines or a
 * quest's checklist lines, so the reducer only stores it and hands it back. The ways
 * overlay's is in its content lines, which the reducer moves only through a row taller than
 * the window.
 */
export type Viewed = {
  readonly scroll: number;
  readonly waysScroll: number;
  readonly pageSizes: PageSizes;
};

/** What the last action did, shown until the next one. */
export type Flash =
  | {
      /** A quest opened with nothing ticked, or one resumed with its ticks. */
      readonly kind: 'accepted' | 'resumed';
      readonly item: string;
      readonly count: number;
    }
  | {
      readonly kind: 'ticked';
      readonly row: Row;
      /** How many of the row's item the tick got: what was left of it, or its whole count when nothing was. */
      readonly count: number;
      /** A step that takes the row's item and now has everything it takes in hand. */
      readonly ready?: string;
    }
  | { readonly kind: 'unticked'; readonly row: Row }
  | { readonly kind: 'complete' }
  /** Not news but a question: Enter starts the quest over, and any other key does not. */
  | { readonly kind: 'startOver' }
  | { readonly kind: 'startedOver' };

/** Everything the interactive mode shows and remembers; the reducer's only input. */
export type State = {
  readonly screen: Screen;
  /**
   * The screens Esc goes back to, latest last, each with its cursor, scroll and ways overlay
   * as they were left. A quest's ticks are not among them, so every copy of one shows the same.
   */
  readonly history: readonly Screen[];
  readonly palette?: Palette | undefined;
  readonly flash?: Flash | undefined;
  /**
   * The page sizes the last frame reported, which PgUp and PgDn move by. Any other action
   * clears them, since they describe the frame before it; the next frame reports new ones.
   */
  readonly pageSizes?: PageSizes | undefined;
  /** What was opened, latest first, with each quest's ticks. */
  readonly opened: readonly Opened[];
  /** Why quests are not being saved, while they are not, in a few words. */
  readonly warning?: string | undefined;
  readonly quit: boolean;
};

/** What the user did, as the adapter reads it from a key, or what a drawn frame reported. */
export type Action =
  /**
   * Typed or pasted text, each character going to the surface it reaches. In the palette
   * it extends the query; elsewhere a key is a shortcut: space or `x` ticks, `j` `k` `h`
   * `l` move, `g` `G` jump to an end, `r` asks to start over, `/` searches and `q` quits.
   */
  | { readonly type: 'type'; readonly text: string }
  /** Deletes the query's last character, its last word, or all of it. */
  | { readonly type: 'erase'; readonly what: 'character' | 'word' | 'all' }
  /** Moves the selection, stopping at either end. */
  | { readonly type: 'move'; readonly by: number }
  /** Moves the selection to the first or last row. */
  | { readonly type: 'jump'; readonly to: 'first' | 'last' }
  /**
   * Left or right: picks a family's variant in the palette, a mob's variant on its page, or
   * one of the things a row of the ways overlay names.
   */
  | { readonly type: 'side'; readonly by: -1 | 1 }
  /**
   * Opens the selection: a palette row, a checklist row's ways, or what a row of a page or of
   * the ways overlay names.
   */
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
  | { readonly type: 'resized' }
  /** What the store holds now, which another window may have changed. */
  | { readonly type: 'loaded'; readonly opened: readonly Opened[] }
  /** Whether quests are being saved: why not, or undefined when they are. */
  | { readonly type: 'warned'; readonly warning: string | undefined };

/** The actions the adapter reports, which leave everything but what they carry as it was. */
type Report = Extract<
  Action,
  { readonly type: 'viewed' | 'resized' | 'loaded' | 'warned' }
>;

/**
 * The actions each surface handles: `reduce` turns a page into a move, and handles
 * the adapter's reports itself.
 */
type SurfaceAction = Exclude<Action, Report | { readonly type: 'page' }>;

/**
 * `terminator x2` or `terminator ×2`: the query and how many to plan for, undefined when
 * none is typed.
 */
export function parseQuery(text: string): {
  readonly query: string;
  readonly count: number | undefined;
} {
  const match = /^(.*\S)\s+[x×*]\s*(\d+)\s*$/i.exec(text);
  const count = Number(match?.[2]);
  return match && count >= 1 && count <= MAX_COUNT
    ? { query: match[1] ?? text, count }
    : { query: text, count: undefined };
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
  if (query.trim()) {
    return { text, entries: search(query, SEARCH_ROWS), selected: 0 };
  }
  // A saved quest whose item another snapshot dropped stays saved, but can't be opened.
  const before = state.opened.filter(({ id }) => catalog.summaryOf(id));
  const suggested = SUGGESTIONS.flatMap((words) => search(words, 1)).filter(
    (entry, index, all) => {
      const id = entryId(entry);
      return (
        !before.some((each) => each.id === id) &&
        all.findIndex((each) => entryId(each) === id) === index
      );
    },
  );
  return {
    text,
    entries: [
      ...before.map(({ id, count }): Entry => ({
        kind: 'item',
        id,
        recent: count,
      })),
      ...suggested,
    ],
    selected: 0,
  };
}

/** The item ids a page's rows open, in row order; a quest's checklist has rows of its own. */
const pageItems = (screen: Screen): readonly string[] =>
  screen.kind === 'home' || screen.kind === 'quest'
    ? []
    : rowItems(sectionsOf(screen));

/** How many rows the screen's cursor moves over. */
const rowCount = (screen: Screen) =>
  screen.kind === 'quest' ? screen.quest.rows.length : pageItems(screen).length;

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

/** The items ticked off a quest; none when it was dropped from what was opened. */
export const doneOf = (state: State, quest: Quest): ReadonlySet<string> =>
  findOpened(state.opened, quest.item, quest.count)?.done ?? new Set();

/** The screen a target opens, as {@link destinationOf} decides. */
function screenFor(
  catalog: ItemCatalog,
  { id, table }: Target,
  count: number,
): Screen {
  const destination = destinationOf(catalog, id);
  if (destination !== 'quest') {
    return { ...pageOf(catalog, destination, id, table), cursor: 0, scroll: 0 };
  }
  return {
    kind: 'quest',
    quest: questOf(catalog, id, count),
    cursor: 0,
    scroll: 0,
  };
}

/**
 * What Enter on a palette row opens, read alike by the reducer and the palette's rows and
 * hint: the row's item, where it leads, the count to open it at, and the ticks a quest
 * resumes with. Only a quest takes a count: its own when it was opened before and nothing
 * is typed, else the one typed after the name, else that of the item's latest quest in
 * progress, else one.
 */
export function entryChoice(
  catalog: ItemCatalog,
  opened: readonly Opened[],
  palette: Palette,
  entry: Entry,
): Opened & { readonly destination: Destination } {
  const id = entryId(entry);
  const destination = destinationOf(catalog, id);
  const count =
    destination === 'quest'
      ? ((entry.kind === 'item' ? entry.recent : undefined) ??
        parseQuery(palette.text).count ??
        resumedCount(opened, id))
      : 1;
  const done = findOpened(opened, id, count)?.done ?? new Set();
  return { id, destination, count, done };
}

/**
 * Opens a target over the current screen, which Esc then returns to. A quest opened before
 * at this count resumes, less any tick whose item its plan no longer gets.
 */
function open(
  catalog: ItemCatalog,
  state: State,
  target: Target,
  count = resumedCount(state.opened, target.id),
): State {
  const { id } = target;
  const screen = screenFor(catalog, target, count);
  const items =
    screen.kind === 'quest' ? screen.quest.rows.map((row) => row.item) : [];
  const before = findOpened(state.opened, id, count)?.done;
  const done = new Set(items.filter((item) => before?.has(item)));
  return {
    screen,
    history:
      state.screen.kind === 'home'
        ? state.history
        : [...state.history, state.screen],
    opened: remember(state.opened, { id, count, done }),
    warning: state.warning,
    quit: false,
    ...(screen.kind === 'quest' && {
      flash: {
        kind: done.size > 0 ? 'resumed' : 'accepted',
        item: id,
        count,
      },
    }),
  };
}

/** The state with a quest's ticks replaced. */
const withDone = (
  state: State,
  { item, count }: Quest,
  done: ReadonlySet<string>,
): State => ({
  ...state,
  opened: remember(state.opened, { id: item, count, done }),
});

/**
 * Ticks the selected row, or unticks it, and says what that did. Ticking moves the
 * selection on to the next row.
 */
function tick(state: State, screen: QuestScreen): State {
  const row = screen.quest.rows[screen.cursor];
  if (!row) {
    return state;
  }
  const { quest } = screen;
  const before = doneOf(state, quest);
  const done = new Set(before);
  if (done.delete(row.item)) {
    return {
      ...withDone(state, quest, done),
      flash: { kind: 'unticked', row },
    };
  }
  const count = remaining(quest, before).rest.get(row.item) || row.count;
  done.add(row.item);
  const { rest, finished } = remaining(quest, done);
  const ready = quest.rows.find(
    (each) =>
      each.kind === 'step' &&
      row.usedBy.includes(each.item) &&
      (rest.get(each.item) ?? 0) > 0 &&
      [...each.step.inputs, ...each.step.currencies].every(
        (part) => rest.get(part.id) === 0,
      ),
  )?.item;
  return {
    ...withDone(state, quest, done),
    screen: withCursor(screen, screen.cursor + 1),
    flash:
      finished === quest.rows.length
        ? { kind: 'complete' }
        : { kind: 'ticked', row, count, ...(ready && { ready }) },
  };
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
    case 'r':
      return doneOf(state, screen.quest).size > 0
        ? { ...state, flash: { kind: 'startOver' } }
        : state;
    default:
      return state;
  }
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

/**
 * Where the interactive mode starts: the palette, empty, over the splash.
 *
 * @param catalog - The item catalog the screens read.
 * @param opened - What earlier runs opened, latest first.
 */
export function initialState(
  catalog: ItemCatalog,
  opened: readonly Opened[] = [],
): State {
  const state: State = {
    screen: { kind: 'home' },
    history: [],
    opened,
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
      if (!entry) {
        return state;
      }
      const { id, count } = entryChoice(catalog, state.opened, palette, entry);
      return open(catalog, state, { id }, count);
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
  h: { type: 'side', by: -1 },
  l: { type: 'side', by: 1 },
  q: { type: 'back' },
};

/** The state with a quest screen's ways overlay replaced, or closed. */
const withWays = (
  state: State,
  screen: QuestScreen,
  ways: Ways | undefined,
): State => ({ ...state, screen: { ...screen, ways } });

/**
 * Applies an action while the ways overlay is open. It moves over the overlay's rows,
 * scrolling first through what the window leaves out of the selected one, picks among the
 * things a row names, opens the picked one, and closes.
 */
function reduceWays(
  catalog: ItemCatalog,
  state: State,
  screen: QuestScreen,
  ways: Ways,
  action: SurfaceAction,
): State {
  const rows = rowTargets(catalog, ways.row);
  const targets = rows[ways.cursor] ?? [];
  switch (action.type) {
    case 'type': {
      const keyed = WAYS_KEYS[action.text];
      return keyed ? reduceWays(catalog, state, screen, ways, keyed) : state;
    }
    case 'move': {
      const { by } = action;
      const hidden = state.pageSizes?.ways?.hidden[by > 0 ? 'down' : 'up'];
      if (hidden) {
        // The view keeps the scroll within the row.
        const scroll = Math.max(0, ways.scroll + by);
        return withWays(state, screen, { ...ways, scroll });
      }
      const cursor = clamp(ways.cursor + by, rows.length);
      return cursor === ways.cursor
        ? state
        : withWays(state, screen, { ...ways, cursor, pick: 0 });
    }
    case 'jump': {
      // Scrolled past either end, so a row taller than the window shows that end of it.
      const [cursor, scroll] =
        action.to === 'first'
          ? [0, 0]
          : [clamp(Infinity, rows.length), Infinity];
      return withWays(state, screen, { ...ways, cursor, pick: 0, scroll });
    }
    case 'side': {
      const pick = clamp(ways.pick + action.by, targets.length);
      return withWays(state, screen, { ...ways, pick });
    }
    case 'open': {
      const target = targets[ways.pick];
      return target ? open(catalog, state, target) : state;
    }
    case 'back':
      return withWays(state, screen, undefined);
    default:
      return state;
  }
}

/** Stores what a frame reported: its lists' scrolls, and their page sizes. */
function viewed(state: State, frame: Viewed): State {
  const { screen } = state;
  const { scroll, waysScroll, pageSizes } = frame;
  switch (screen.kind) {
    case 'home':
      return { ...state, pageSizes };
    case 'quest': {
      const ways = screen.ways && { ...screen.ways, scroll: waysScroll };
      return { ...state, screen: { ...screen, scroll, ways }, pageSizes };
    }
    default:
      return { ...state, screen: { ...screen, scroll }, pageSizes };
  }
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
 * or the terminal was resized since. What the adapter reports changes nothing else, so it
 * keeps the flash.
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
  switch (action.type) {
    case 'viewed':
      return viewed(state, action.frame);
    case 'resized':
      return { ...state, pageSizes: undefined };
    case 'loaded':
      return { ...state, opened: action.opened };
    case 'warned':
      return { ...state, warning: action.warning };
  }
  const next = act(catalog, state, action);
  return next.pageSizes ? { ...next, pageSizes: undefined } : next;
}

/** Applies a user's action, as {@link reduce} describes. */
function act(
  catalog: ItemCatalog,
  state: State,
  action: Exclude<Action, Report>,
): State {
  if (action.type === 'page') {
    const front = waysOn(state.screen) ? 'ways' : 'screen';
    const list = state.palette ? 'palette' : front;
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
    const { screen } = state;
    return {
      ...state,
      screen: screen.kind === 'quest' ? { ...screen, ways: undefined } : screen,
      flash: undefined,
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
  if (state.screen.kind === 'quest' && state.screen.ways) {
    return reduceWays(catalog, state, state.screen, state.screen.ways, action);
  }
  // Any key clears the flash; an action that has news sets a new one.
  const quiet: State = { ...state, flash: undefined };
  const { screen } = quiet;
  if (state.flash?.kind === 'startOver' && screen.kind === 'quest') {
    // The question takes Enter and Esc; any other key drops it and does what it always does.
    if (action.type === 'open') {
      return {
        ...withDone(quiet, screen.quest, new Set()),
        screen: withCursor(screen, 0),
        flash: { kind: 'startedOver' },
      };
    }
    if (action.type === 'back') {
      return quiet;
    }
  }
  switch (action.type) {
    case 'type':
      return shortcut(catalog, quiet, action.text);
    case 'open': {
      if (screen.kind === 'quest') {
        const row = screen.quest.rows[screen.cursor];
        return row
          ? withWays(quiet, screen, { row, cursor: 0, pick: 0, scroll: 0 })
          : quiet;
      }
      const id = pageItems(screen)[screen.kind === 'home' ? 0 : screen.cursor];
      return id === undefined ? quiet : open(catalog, quiet, { id });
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
