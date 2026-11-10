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
import { drawFrame } from './view.ts';

const catalog = await loadItemCatalog(committedDataDirectory(), null);
const snapshot: Snapshot = JSON.parse(
  await readFile(join(committedDataDirectory(), 'snapshot.json'), 'utf8'),
);

it("shows every committed mutation's whole layout or rule in an 80×18 window", () => {
  const clipped = snapshot.mutations.flatMap(({ id }) => {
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
    // The id on the title line shows the search opened this mutation's own page.
    expect(lines.some((line) => line.includes(id))).toBe(true);
    return lines.some((line) => line.trim() === '…') ? [id] : [];
  });
  expect(clipped).toEqual([]);
});
