// The interactive mode's behaviour, with no terminal: a pure reducer over the catalog.
// The adapter draws a State and turns keys into Actions; nothing here draws or reads keys,
// so the behaviour is tested directly and survives a change of terminal library.
import {
  isListedWay,
  itemWays,
  listWays,
  type ItemCatalog,
  type ItemWays,
  type SearchRow,
  type Way,
} from '@grind/core';

/** How many search rows the search screen asks for; a person narrows them by typing. */
const SEARCH_ROWS = 50;

/**
 * The search screen: the query, its rows as the core's search ranks them, and every
 * item id a row offers, in order, so each member of a family row is its own entry.
 */
type SearchScreen = {
  readonly kind: 'search';
  readonly query: string;
  readonly rows: readonly SearchRow[];
  readonly entries: readonly string[];
  readonly selected: number;
};

/** The item screen: an item's ways, and the inputs those ways take, to walk on to. */
type ItemScreen = {
  readonly kind: 'item';
  readonly id: string;
  readonly ways: ItemWays;
  readonly inputs: readonly string[];
  readonly selected: number;
};

export type Screen = SearchScreen | ItemScreen;

/** The current screen, the screens to go back to, and whether the user has quit. */
export type State = {
  readonly screen: Screen;
  readonly history: readonly Screen[];
  readonly quit: boolean;
};

export type Action =
  /** Typed or pasted text. On the item screen, `q` quits. */
  | { readonly type: 'type'; readonly text: string }
  /** Deletes the query's last character. */
  | { readonly type: 'erase' }
  /** Moves the selection, stopping at either end of the list. */
  | { readonly type: 'move'; readonly by: number }
  /** Opens the selected entry or input as an item screen. */
  | { readonly type: 'open' }
  /** Returns to the previous screen as it was left. */
  | { readonly type: 'back' }
  | { readonly type: 'quit' };

const entriesOf = (rows: readonly SearchRow[]) =>
  rows.flatMap((row) =>
    row.kind === 'item' ? [row.item.id] : row.members.map(({ id }) => id),
  );

function searchScreen(catalog: ItemCatalog, query: string): SearchScreen {
  const { rows } = catalog.search(query, SEARCH_ROWS, 0);
  return { kind: 'search', query, rows, entries: entriesOf(rows), selected: 0 };
}

/** The item ids a way takes: its recipe's or offer's item costs, or its fusion shards. */
function wayInputs(way: Way): readonly string[] {
  if (isListedWay(way)) return [];
  switch (way.method) {
    case 'crafting':
    case 'forging':
    case 'kat':
    case 'npcShopsAndTrades':
      return way.record.costs.flatMap((cost) =>
        cost.kind === 'item' ? [cost.id] : [],
      );
    case 'shardFusion':
      return [...way.record.idOrigins, ...way.record.chameleonOrigins].flatMap(
        (pair) => pair.map(({ id }) => id),
      );
    // A drop's mob and a shard's hunting lines are not things it is made from.
    case 'mobDrops':
    case 'slayers':
    case 'dungeons':
    case 'glaciteMineshafts':
    case 'gathering':
    case 'hunting':
    case 'openingContainers':
      return [];
  }
}

function itemScreen(catalog: ItemCatalog, id: string): ItemScreen {
  const ways = itemWays(catalog, id);
  const inputs = new Set(listWays(ways).flatMap(wayInputs));
  return {
    kind: 'item',
    id,
    ways,
    // Once each, in the order the ways name them, and only items the catalog holds.
    inputs: [...inputs].filter((input) => catalog.item(input) !== undefined),
    selected: 0,
  };
}

/** Where the interactive mode starts: an empty search. */
export const initialState: State = {
  screen: { kind: 'search', query: '', rows: [], entries: [], selected: 0 },
  history: [],
  quit: false,
};

/**
 * Applies one action. An action with nothing to act on, such as moving past the end of
 * a list or going back from the first screen, answers the same state object.
 *
 * @param catalog - The item catalog the screens read.
 * @param state - The state before the action.
 * @param action - What the user did.
 * @returns The state after it.
 */
export function reduce(
  catalog: ItemCatalog,
  state: State,
  action: Action,
): State {
  const { screen } = state;
  switch (action.type) {
    case 'quit':
      return { ...state, quit: true };
    case 'type':
      if (screen.kind === 'item')
        return action.text === 'q' ? { ...state, quit: true } : state;
      return {
        ...state,
        screen: searchScreen(catalog, screen.query + action.text),
      };
    case 'erase':
      if (screen.kind !== 'search' || screen.query === '') return state;
      return {
        ...state,
        screen: searchScreen(catalog, [...screen.query].slice(0, -1).join('')),
      };
    case 'move': {
      const length =
        screen.kind === 'search' ? screen.entries.length : screen.inputs.length;
      const selected = Math.max(
        0,
        Math.min(length - 1, screen.selected + action.by),
      );
      return selected === screen.selected
        ? state
        : { ...state, screen: { ...screen, selected } };
    }
    case 'open': {
      const list = screen.kind === 'search' ? screen.entries : screen.inputs;
      const id = list[screen.selected];
      if (id === undefined) return state;
      return {
        ...state,
        screen: itemScreen(catalog, id),
        history: [...state.history, screen],
      };
    }
    case 'back': {
      const previous = state.history.at(-1);
      if (!previous) return state;
      return {
        ...state,
        screen: previous,
        history: state.history.slice(0, -1),
      };
    }
  }
}
