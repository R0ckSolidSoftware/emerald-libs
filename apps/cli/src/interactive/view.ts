// What the interactive mode shows for a state, as lines for a window of a given height.
// Pure and library-free: the adapter only fits these lines to the width and highlights
// the selected one.
import type { ItemCatalog } from '@grind/core';
import { formatWays } from '../format-ways.ts';
import { searchLines } from '../format-search.ts';
import * as style from '../style.ts';
import type { State } from './state.ts';

/** A drawn screen: its lines, the selected line if any, and the scroll actually used. */
export type Frame = {
  readonly lines: readonly string[];
  readonly selected?: number;
  readonly scroll: number;
};

const SEARCH_HELP = 'Type to search · ↑/↓ choose · Enter open · Ctrl+C quit';
const ITEM_HELP =
  'Esc back · ↑/↓ choose an input · Enter open it · PgUp/PgDn scroll · q quit';

/** The first index of a window of `size` over `length` items that shows `index`. */
const windowStart = (index: number, size: number, length: number) =>
  Math.max(0, Math.min(index - size + 1, length - size));

/**
 * Draws a state.
 *
 * @remarks
 * The search screen keeps the selected entry in view. The item screen shows the item's
 * ways as `grind ways` prints them, scrolled by `scroll`, above a panel of its inputs
 * that keeps the selected input in view.
 *
 * @param catalog - The item catalog, for names.
 * @param state - The state to draw.
 * @param height - The window's height in lines.
 * @param scroll - How far the item screen's ways are scrolled; clamped here.
 */
export function drawFrame(
  catalog: ItemCatalog,
  { screen }: State,
  height: number,
  scroll: number,
): Frame {
  if (screen.kind === 'search') {
    const top = [style.dim(SEARCH_HELP), '', `Search: ${screen.query}▏`, ''];
    const lines = searchLines(screen.rows);
    if (lines.length === 0) {
      const hint = screen.query.trim()
        ? 'No matches.'
        : 'Type an item name or id.';
      return { lines: [...top, style.dim(hint)], scroll: 0 };
    }
    const target = screen.entries[screen.selected];
    const at = lines.findIndex(({ entry }) => entry === target);
    const room = Math.max(1, height - top.length);
    const start = windowStart(at, room, lines.length);
    return {
      lines: [
        ...top,
        ...lines.slice(start, start + room).map(({ text }) => text),
      ],
      selected: top.length + at - start,
      scroll: 0,
    };
  }

  const item = catalog.summaryOf(screen.id);
  const ways = item ? formatWays(item, screen.ways).split('\n') : [];
  // A third of the window, at least three lines, but never so tall that the help, one
  // line of ways and the panel's heading no longer fit.
  const panelSize = Math.max(
    1,
    Math.min(
      Math.max(1, screen.inputs.length),
      Math.max(3, Math.floor(height / 3)),
      height - 4,
    ),
  );
  const first = windowStart(screen.selected, panelSize, screen.inputs.length);
  const inputs =
    screen.inputs.length === 0
      ? [style.dim('  none')]
      : screen.inputs
          .slice(first, first + panelSize)
          .map(
            (id) =>
              `  ${style.title(id)}  ${catalog.summaryOf(id)?.displayName ?? ''}`,
          );
  const room = Math.max(1, height - 2 - 1 - inputs.length);
  const used = Math.max(0, Math.min(scroll, ways.length - room));
  const shown = ways.slice(used, used + room);
  const padding = Array.from({ length: room - shown.length }, () => '');
  const panelTop = 2 + room + 1;
  return {
    lines: [
      style.dim(ITEM_HELP),
      '',
      ...shown,
      ...padding,
      style.dim(`── Inputs (${screen.inputs.length}) ──`),
      ...inputs,
    ],
    ...(screen.inputs.length > 0 && {
      selected: panelTop + screen.selected - first,
    }),
    scroll: used,
  };
}
