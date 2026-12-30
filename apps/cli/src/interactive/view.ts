// The interactive mode's pure view: what it shows for a state, as lines exactly the window's
// size. The adapter supplies the Paint, and hands what the frame reports back to the reducer.
// The frame owns the layout: it gives each screen its rows and each overlay a box, and each
// surface draws in that room in its own module under `view/`, with the helpers of `view/kit.ts`.
import type { ItemCatalog } from '@r0cksolid/emerald-core';
import { xpOn } from './levels.ts';
import { inHand } from './opened.ts';
import { remaining } from './quest.ts';
import { progressOf, waysOn } from './state.ts';
import type { PageSize, PageSizes, State, Viewed } from './state.ts';
import type { Paint } from './theme.ts';
import { kitOf } from './view/kit.ts';
import { levelsView } from './view/levels.ts';
import { pageView } from './view/page.ts';
import { enterHint, paletteView } from './view/palette.ts';
import { questView } from './view/quest.ts';
import { waysView } from './view/ways.ts';

/**
 * A drawn frame: exactly `height` lines, and what the reducer keeps of it (see
 * {@link Viewed}): how far the screen's list and the ways overlay ended up scrolled, and
 * the page size of each list. `dropped` counts the rows that did not fit: screen lines
 * past the window's height, the lines of a page's fixed head (a Greenhouse layout) the
 * page could not fit above its selected row, and overlay lines past its last line.
 * `selectedLine` is the first line of the selected row of the surface in front: the
 * palette's entry, else the ways overlay's row, else the quest checklist's or the page
 * table's. It is absent when that line is not in the window, and on a surface with no
 * selected row, such as the splash or a palette with no result.
 */
export type Frame = Viewed & {
  readonly lines: readonly string[];
  readonly dropped: number;
  readonly selectedLine: number | undefined;
};

/** A page of `rows` each way, for a list whose window no table chrome breaks up. */
const evenly = (rows: number): PageSize => ({ up: rows, down: rows });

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

/** A window's size in columns and lines. */
type Size = { readonly width: number; readonly height: number };

/** Whether a window is smaller than {@link MIN_SIZE}, so a frame shows only that. */
export const isTooSmall = ({ width, height }: Size) =>
  width < MIN_SIZE.width || height < MIN_SIZE.height;

/**
 * Draws one frame of a state. At every size from {@link MIN_SIZE} up, the frame drops
 * nothing it was given, and when the surface in front has a selected row, it draws that
 * row: `dropped` is 0 and `selectedLine` is set. Two things can break this: a Greenhouse
 * layout taller than any committed one, whose lost lines the frame counts in `dropped`, and
 * a row of the ways overlay that is taller than its window with the headings over it, which
 * scrolls through its lines, so its first one can be out of view.
 * A window smaller than {@link MIN_SIZE} shows only the size it needs and the key that
 * always quits, drops nothing and selects no line, and keeps every scroll position, so
 * nothing is lost while the window is small. The screen's list starts at its screen's
 * `scroll`, moved as little as it can be to keep the selection in view, and the frame
 * returns where it ended up.
 *
 * @param catalog - The item catalog, for names, ways and plans.
 * @param state - The state to draw.
 * @param size - The window's size in columns and lines.
 * @param paint - Draws styles and measures text; the adapter's, or a test's.
 */
export function drawFrame(
  catalog: ItemCatalog,
  state: State,
  size: Size,
  paint: Paint,
): Frame {
  const { width, height } = size;
  const kit = kitOf(catalog, paint, state.warning);
  const { screen } = state;
  const open = waysOn(screen);
  if (isTooSmall(size)) {
    const notice = [
      `${MIN_SIZE.width} × ${MIN_SIZE.height} is the smallest window.`,
      'Ctrl+C quits.',
    ];
    return {
      lines: Array.from({ length: height }, (_, index) =>
        kit.fill(kit.t.muted(notice[index] ?? ''), width),
      ),
      scroll: 'scroll' in screen ? screen.scroll : 0,
      waysScroll: open?.scroll ?? 0,
      tooSmall: true,
      dropped: 0,
      selectedLine: undefined,
      pageSizes: { screen: undefined, palette: undefined, ways: undefined },
    };
  }
  // The screen under the overlays, as its kind draws it.
  const drawScreen = () => {
    switch (screen.kind) {
      case 'home':
        return {
          lines: questView(kit).splash(
            width,
            height,
            enterHint(catalog, state),
          ),
          scroll: 0,
          selectedLine: undefined,
          pageSize: undefined,
          dropped: 0,
        };
      case 'quest': {
        const quest = questView(kit).quest(
          screen,
          progressOf(state, screen.quest),
          state.flash,
          state.history.length > 0,
          width,
          height,
        );
        return { ...quest, dropped: 0 };
      }
      case 'levels': {
        const page = levelsView(kit).levels(
          screen,
          xpOn(state.xp, screen.page),
          width,
          height,
        );
        return { ...page, scroll: 0, dropped: 0 };
      }
      default:
        return pageView(kit).page(screen, width, height);
    }
  };
  const drawn = drawScreen();
  // A line index, if it made it into the window.
  const kept = (line: number | undefined) =>
    line !== undefined && line < height ? line : undefined;
  // Every line is filled to the full width on the canvas before an overlay covers part
  // of it, so the line's background carries on past the overlay's right edge.
  let lines = drawn.lines.slice(0, height).map((line) => kit.fill(line, width));
  let dropped = drawn.dropped + Math.max(0, drawn.lines.length - height);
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
    pageSizes = { ...pageSizes, palette: evenly(box.pageSize) };
  }
  if (screen.kind === 'quest' && open) {
    const { top, rows } = waysBox(height);
    const { rest } = remaining(
      screen.quest,
      inHand(progressOf(state, screen.quest)),
    );
    const box = waysView(kit).ways(
      open,
      rest.get(open.row.item) ?? 0,
      width,
      rows,
    );
    waysScroll = box.scroll;
    const laid = kit.over(lines, box.lines, top, width);
    lines = laid.lines;
    dropped += laid.dropped;
    selectedLine = kept(
      box.selectedLine === undefined ? undefined : top + box.selectedLine,
    );
    pageSizes = { ...pageSizes, ways: box.pageSize };
  }
  return {
    lines,
    scroll: drawn.scroll,
    waysScroll,
    tooSmall: false,
    dropped,
    selectedLine,
    pageSizes,
  };
}
