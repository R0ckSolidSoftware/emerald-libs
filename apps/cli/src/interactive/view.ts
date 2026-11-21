// The interactive mode's pure view: what it shows for a state, as lines exactly the window's
// size. The adapter supplies the Paint, and keeps the screen's scroll position the view returns.
// The frame owns the layout: it gives each screen its rows and each overlay a box, and each
// surface draws in that room in its own module under `view/`, with the helpers of `view/kit.ts`.
import type { ItemCatalog } from '@r0cksolid/emerald-core';
import type { State } from './state.ts';
import type { Paint } from './theme.ts';
import { kitOf } from './view/kit.ts';
import { pageView } from './view/page.ts';
import { paletteView } from './view/palette.ts';
import { questView } from './view/quest.ts';
import { waysView } from './view/ways.ts';

/**
 * A drawn frame: exactly `height` lines, how far the screen's list is scrolled, and the
 * ways overlay's scroll clamped to its length. `dropped` counts the rows that did not fit:
 * screen lines past the window's height and overlay lines past its last line.
 * `selectedLine` is the line holding the selected row of the surface in front: the
 * palette's entry when it is open, else the quest tree's or the page table's row. It is
 * absent when that row is not in the window, when the ways overlay is open, and on a
 * surface with no selected row, such as the splash or a palette with no result.
 * `pageSizes` holds, for each list the frame drew, how many of its lines fit in its window:
 * the quest tree's rows, the lines of a page's scrolling tables (their rows, and each
 * table's rule and column titles), the palette's entries, and the ways overlay's content
 * lines. A list the frame did not draw has none.
 */
export type Frame = {
  readonly lines: readonly string[];
  readonly scroll: number;
  readonly waysScroll: number;
  readonly dropped: number;
  readonly selectedLine: number | undefined;
  readonly pageSizes: PageSizes;
};

/** How many lines of each list a frame drew fit in its window; see {@link Frame}. */
export type PageSizes = {
  readonly screen: number | undefined;
  readonly palette: number | undefined;
  readonly ways: number | undefined;
};

/** Where an overlay sits: from line `top`, `rows` lines tall. */
type Box = { readonly top: number; readonly rows: number };

/** The palette's box: from below the screen's title, near the top, to the last line. */
function paletteBox(height: number): Box {
  const top = Math.max(2, Math.floor(height * 0.14));
  return { top, rows: height - top };
}

/** The ways overlay's box: below the screen's title, leaving a margin above the bottom. */
const waysBox = (height: number): Box => ({ top: 2, rows: height - 4 });

/** The smallest window the screens and overlays are laid out for. */
export const MIN_SIZE = { width: 40, height: 15 } as const;

/**
 * Draws one frame of a state. At every size from {@link MIN_SIZE} up, the frame drops
 * nothing it was given, and when the surface in front has a selected row, it draws that
 * row: `dropped` is 0 and `selectedLine` is set. A window smaller than {@link MIN_SIZE}
 * shows only a line asking for a larger one, drops nothing and selects no line, and keeps
 * every scroll position, so nothing is lost while the window is small.
 *
 * @param catalog - The item catalog, for names, ways and plans.
 * @param state - The state to draw.
 * @param size - The window's size in columns and lines.
 * @param scroll - How far the screen's list was scrolled; the frame moves it as little
 * as it can to keep the selection in view, and returns where it ended up.
 * @param paint - Draws styles and measures text; the adapter's, or a test's.
 */
export function drawFrame(
  catalog: ItemCatalog,
  state: State,
  size: { readonly width: number; readonly height: number },
  scroll: number,
  paint: Paint,
): Frame {
  const { width, height } = size;
  const kit = kitOf(catalog, paint);
  if (width < MIN_SIZE.width || height < MIN_SIZE.height)
    return {
      lines: Array.from({ length: height }, (_, index) =>
        kit.fill(
          index === 0
            ? kit.t.muted(
                `Make the window at least ${MIN_SIZE.width} × ${MIN_SIZE.height}.`,
              )
            : '',
          width,
        ),
      ),
      scroll,
      waysScroll: state.ways?.scroll ?? 0,
      dropped: 0,
      selectedLine: undefined,
      pageSizes: { screen: undefined, palette: undefined, ways: undefined },
    };
  const { screen } = state;
  const drawn =
    screen.kind === 'quest'
      ? questView(kit).quest(
          screen,
          state.flash,
          state.history.length > 0,
          width,
          height,
          scroll,
        )
      : screen.kind === 'home'
        ? {
            lines: questView(kit).splash(width, height),
            scroll: 0,
            selectedLine: undefined,
            pageSize: undefined,
          }
        : pageView(kit).page(screen, width, height, scroll);
  // A line index, if it made it into the window.
  const kept = (line: number | undefined) =>
    line !== undefined && line < height ? line : undefined;
  // Every line is filled to the full width on the canvas before an overlay covers part
  // of it, so the line's background carries on past the overlay's right edge.
  let lines = drawn.lines.slice(0, height).map((line) => kit.fill(line, width));
  let dropped = Math.max(0, drawn.lines.length - height);
  let selectedLine = kept(drawn.selectedLine);
  let waysScroll = 0;
  let pageSizes: PageSizes = {
    screen: drawn.pageSize,
    palette: undefined,
    ways: undefined,
  };
  if (state.palette) {
    const { top, rows } = paletteBox(height);
    const box = paletteView(kit).palette(state, width, rows);
    const laid = kit.over(lines, box.lines, top, width);
    lines = laid.lines;
    dropped += laid.dropped;
    selectedLine = kept(
      box.selectedLine === undefined ? undefined : top + box.selectedLine,
    );
    pageSizes = { ...pageSizes, palette: box.pageSize };
  }
  if (state.ways) {
    const { top, rows } = waysBox(height);
    const box = waysView(kit).ways(
      state.ways.node,
      width,
      rows,
      state.ways.scroll,
    );
    waysScroll = box.scroll;
    const laid = kit.over(lines, box.lines, top, width);
    lines = laid.lines;
    dropped += laid.dropped;
    selectedLine = undefined;
    pageSizes = { ...pageSizes, ways: box.pageSize };
  }
  return {
    lines,
    scroll: drawn.scroll,
    waysScroll,
    dropped,
    selectedLine,
    pageSizes,
  };
}
