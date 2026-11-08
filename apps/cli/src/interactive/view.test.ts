import { expect, it } from 'vitest';
import { catalog, catalogIn } from './fixture.test-helper.ts';
import { initialState, reduce, type Action, type State } from './state.ts';
import type { Paint } from './theme.ts';
import { drawFrame, MIN_SIZE } from './view.ts';

/** A Paint without colour, one column per character, so a line's width is its length. */
const width = (text: string) => [...text].length;
const cut = (text: string, columns: number) =>
  [...text].slice(0, Math.max(0, columns)).join('');
const plain: Paint = {
  style: (text) => text,
  background: () => '',
  line: (text, columns) => {
    const fitted = cut(text, columns);
    return fitted + ' '.repeat(columns - width(fitted));
  },
  width,
  truncate: cut,
  wrap: (text, columns) => {
    const characters = [...text];
    const step = Math.max(1, columns);
    return Array.from(
      { length: Math.max(1, Math.ceil(characters.length / step)) },
      (_, index) => characters.slice(index * step, (index + 1) * step).join(''),
    );
  },
  overlay: (base, box, column, boxWidth) =>
    cut(base, column) + box + [...base].slice(column + boxWidth).join(''),
};

const after = (actions: Action[]) =>
  actions.reduce<State>(
    (state, action) => reduce(catalog, state, action),
    initialState(catalog),
  );
const type = (text: string): Action => ({ type: 'type', text });
const open: Action = { type: 'open' };

const screens: Record<string, State> = {
  home: initialState(catalog),
  quest: after([type('tiger'), open]),
  palette: after([type('tiger'), open, { type: 'search' }, type('zea')]),
  ways: after([type('tiger'), open, open]),
  mob: after([type('zealot'), open]),
  npc: after([type('mine merchant'), open]),
  noWay: after([type('enchanted raw chicken'), open]),
  fusion: after([type('grove shard'), open, open]),
};

it('draws every screen and overlay to exactly the window, from the smallest up', () => {
  for (const [name, state] of Object.entries(screens))
    for (const columns of [MIN_SIZE.width, 41, 80, 109, 110, 200])
      for (const rows of [MIN_SIZE.height, 13, 24, 60]) {
        const { lines } = drawFrame(
          catalog,
          state,
          { width: columns, height: rows },
          0,
          plain,
        );
        expect(lines, `${name} at ${columns}×${rows}`).toHaveLength(rows);
        expect(
          lines.filter((line) => width(line) !== columns),
          `${name} at ${columns}×${rows}`,
        ).toEqual([]);
      }
});

it('asks for a larger window below the smallest, keeping where the overlay was scrolled', () => {
  const ways = screens.ways;
  if (!ways?.ways) throw new Error('The ways overlay did not open.');
  const scrolled = { ...ways, ways: { ...ways.ways, scroll: 3 } };
  for (const [columns, rows] of [
    [6, 24],
    [80, 4],
    [MIN_SIZE.width - 1, MIN_SIZE.height],
  ] as const) {
    const frame = drawFrame(
      catalog,
      scrolled,
      { width: columns, height: rows },
      5,
      plain,
    );
    expect(frame.lines).toHaveLength(rows);
    expect(frame).toMatchObject({ scroll: 5, waysScroll: 3 });
  }
});

it('marks an incomplete NPC offer rather than pricing it as complete', () => {
  const { lines } = drawFrame(
    catalog,
    screens.npc ?? initialState(catalog),
    { width: 120, height: 40 },
    0,
    plain,
  );
  // The fixture's Diamonite offer names an item the snapshot lacks.
  const row = lines.find((line) => line.includes('Diamonite'));
  expect(row).toContain('incomplete');
});

it("lists a shard's fusion options in its ways overlay, marking the pair it fuses", () => {
  // The Grove Shard fuses from the Fly Shard below it, which is hunted.
  const drawn = (state: State | undefined) =>
    drawFrame(
      catalog,
      state ?? initialState(catalog),
      { width: 160, height: 60 },
      0,
      plain,
    ).lines.join('\n');
  expect(drawn(screens.fusion)).toContain(
    // The overlay is at most 100 columns wide, and this test's paint wraps mid-word.
    '• 5 × Fly Shard + 5 × Earthworm Shard → 2 · each costs 5 guaranteed hunted shards · plan',
  );
  const fly = drawn(
    after([type('grove shard'), open, { type: 'move', by: 1 }, open]),
  );
  expect(fly).toContain('Fly Shard  ATTRIBUTE_SHARD_FORTUNATE_FARMER;1');
  expect(fly).toContain(
    '• 2 × Grove Shard + 2 × Grove Shard → 1 · each costs 20 guaranteed hunted shards',
  );
  expect(fly).not.toContain('· plan');
});

it('labels the quest totals as base values', () => {
  const { lines } = drawFrame(
    catalog,
    screens.quest ?? initialState(catalog),
    { width: 160, height: 40 },
    0,
    plain,
  );
  expect(lines.join('\n')).toMatch(/base (coins left|station time)/);
});

it.each([
  ['roman', 'I–V'],
  ['number', '1–5'],
] as const)(
  "writes a family row's tiers in the catalog's %s style",
  (style, range) => {
    const styled = catalogIn(style);
    const { lines } = drawFrame(
      styled,
      reduce(styled, initialState(styled), type('acacia')),
      { width: 120, height: 40 },
      0,
      plain,
    );
    // The fixture's Acacia Minions are tiers I, II, III and V.
    expect(lines.find((line) => line.includes('Acacia Minion'))).toContain(
      range,
    );
  },
);
