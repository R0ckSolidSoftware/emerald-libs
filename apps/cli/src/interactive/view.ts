// What the interactive mode shows for a state: the quest log, a mob's, NPC's or no-way
// item's page, the palette and the ways overlay, as lines exactly the window's size. Pure:
// the adapter supplies the Paint, and keeps the screen's scroll position the view returns.
// Each surface draws in its own module under `view/`, with the helpers of `view/kit.ts`.
import type { ItemCatalog } from '@grind/core';
import type { State } from './state.ts';
import type { Paint } from './theme.ts';
import { kitOf } from './view/kit.ts';
import { pageView } from './view/page.ts';
import { paletteView } from './view/palette.ts';
import { questView } from './view/quest.ts';
import { waysView } from './view/ways.ts';

/**
 * A drawn frame: exactly `height` lines, how far the screen's list is scrolled, and the
 * ways overlay's scroll clamped to its length.
 */
export type Frame = {
  readonly lines: readonly string[];
  readonly scroll: number;
  readonly waysScroll: number;
};

/**
 * Draws one frame of a state.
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
        ? { lines: questView(kit).splash(width, height), scroll: 0 }
        : pageView(kit).page(screen, width, height, scroll);
  // Every line is filled to the full width on the canvas before an overlay covers part
  // of it, so the line's background carries on past the overlay's right edge.
  let lines = drawn.lines.slice(0, height).map((line) => kit.fill(line, width));
  let waysScroll = 0;
  if (state.palette)
    lines = kit.over(
      lines,
      paletteView(kit).palette(state, width, height),
      Math.max(2, Math.floor(height * 0.14)),
      width,
    );
  if (state.ways) {
    const box = waysView(kit).ways(
      state.ways.node,
      width,
      height,
      state.ways.scroll,
    );
    waysScroll = box.scroll;
    lines = kit.over(lines, box.lines, 2, width);
  }
  return { lines, scroll: drawn.scroll, waysScroll };
}
