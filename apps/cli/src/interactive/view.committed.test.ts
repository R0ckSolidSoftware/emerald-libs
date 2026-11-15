import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Snapshot } from '@r0cksolid/emerald-core';
import {
  committedDataDirectory,
  loadItemCatalog,
} from '@r0cksolid/emerald-core/loader';
import { expect, it } from 'vitest';
import { plain } from './paint.test-helper.ts';
import { initialState, reduce, type Action } from './state.ts';
import { drawFrame, MIN_SIZE } from './view.ts';

const catalog = await loadItemCatalog(committedDataDirectory(), null);
const snapshot: Snapshot = JSON.parse(
  await readFile(join(committedDataDirectory(), 'snapshot.json'), 'utf8'),
);

/** Searches for an item by its name, opens it, and draws its page at 80×18. */
function pageAt80x18(id: string): readonly string[] {
  const name = catalog.item(id)?.displayName ?? id;
  const actions: Action[] = [
    { type: 'type', text: name.toLowerCase() },
    { type: 'open' },
  ];
  const page = actions.reduce(
    (state, action) => reduce(catalog, state, action),
    initialState(catalog),
  );
  const lines = drawFrame(
    catalog,
    page,
    { width: 80, height: 18 },
    0,
    plain,
  ).lines;
  // The id on the title line shows the search opened this item's own page.
  expect(lines.some((line) => line.includes(id))).toBe(true);
  return lines;
}

it("shows every committed mutation's whole layout or rule in an 80×18 window", () => {
  const clipped = snapshot.mutations
    .map(({ id }) => id)
    .filter((id) => pageAt80x18(id).some((line) => line.trim() === '…'));
  expect(clipped).toEqual([]);
});

it('keeps the selected row in view on a mob page with variant tabs and long facts', () => {
  // These mobs' facts fill the window, and their variant tabs take one more line.
  const hidden = [
    'GAIA_CONSTRUCT_MONSTER',
    'MINOS_CHAMPION_MONSTER',
    'MINOS_HUNTER_MONSTER',
    'MINOTAUR_MONSTER',
    'NECRON_BOSS',
  ].filter((id) => !pageAt80x18(id).some((line) => line.startsWith('▌')));
  expect(hidden).toEqual([]);
});

it('draws the frame the mode starts on whole at every height, its selected row in view', () => {
  // Only the committed catalog has enough suggestions to fill the start-up palette.
  const start = initialState(catalog);
  const wrong = Array.from(
    { length: 41 - MIN_SIZE.height },
    (_, index) => MIN_SIZE.height + index,
  ).filter((height) => {
    const { dropped, selectedLine } = drawFrame(
      catalog,
      start,
      { width: 80, height },
      0,
      plain,
    );
    return (
      dropped > 0 ||
      selectedLine === undefined ||
      selectedLine < 0 ||
      selectedLine >= height
    );
  });
  expect(wrong).toEqual([]);
});
