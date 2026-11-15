import { expect, it } from 'vitest';
import { catalog, catalogIn } from './fixture.test-helper.ts';
import { plain } from './paint.test-helper.ts';
import { initialState, reduce, type Action, type State } from './state.ts';
import type { Paint } from './theme.ts';
import { drawFrame, MIN_SIZE } from './view.ts';
import { kitOf } from './view/kit.ts';

const after = (actions: Action[]) =>
  actions.reduce<State>(
    (state, action) => reduce(catalog, state, action),
    initialState(catalog),
  );
const type = (text: string): Action => ({ type: 'type', text });
const open: Action = { type: 'open' };
const move = (by: number): Action => ({ type: 'move', by });

const screens: Record<string, State> = {
  home: initialState(catalog),
  quest: after([type('tiger'), open]),
  palette: after([type('tiger'), open, { type: 'search' }, type('zea')]),
  ways: after([type('tiger'), open, open]),
  mob: after([type('zealot'), open]),
  npc: after([type('mine merchant'), open]),
  noWay: after([type('enchanted raw chicken'), open]),
  greenhouse: after([type('duskbloom'), open]),
  special: after([type('lonelily'), open]),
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
          lines.filter((line) => plain.width(line) !== columns),
          `${name} at ${columns}×${rows}`,
        ).toEqual([]);
      }
});

it('counts the rows of an overlay box that reach past the last line', () => {
  const kit = kitOf(catalog, plain);
  const { lines, dropped } = kit.over(
    ['aaaa', 'bbbb', 'cccc'],
    ['11', '22', '33', '44'],
    1,
    4,
  );
  expect(lines).toEqual(['aaaa', 'b11b', 'c22c']);
  expect(dropped).toBe(2);
});

it.each([
  ['the quest tree', after([type('tiger'), open, move(1)]), 'Raw Chicken'],
  ["a page's table", after([type('zealot'), open, move(2)]), 'Diamonite'],
  [
    'the open palette',
    after([
      type('tiger'),
      open,
      { type: 'search' },
      type('enchanted'),
      move(2),
    ]),
    'Enchanted Raw Chicken',
  ],
])("reports the line that shows %s's selected row", (_, state, text) => {
  const { lines, dropped, selectedLine } = drawFrame(
    catalog,
    state,
    { width: 80, height: 24 },
    0,
    plain,
  );
  expect(dropped).toBe(0);
  // The first line that shows the row's text, so not the strip under the tree or table.
  expect(selectedLine).toBe(lines.findIndex((line) => line.includes(text)));
});

it('reports no selected line where the surface in front has none in view', () => {
  const quest = after([type('tiger'), open]);
  const cases: [string, State, { width: number; height: number }][] = [
    [
      'the ways overlay',
      after([type('tiger'), open, open]),
      { width: 80, height: 24 },
    ],
    [
      'a palette with no result',
      reduce(
        catalog,
        reduce(catalog, quest, { type: 'search' }),
        type('qqqzzz'),
      ),
      { width: 80, height: 24 },
    ],
    [
      'the splash',
      { ...initialState(catalog), palette: undefined },
      { width: 80, height: 24 },
    ],
    [
      'a window under the smallest',
      quest,
      { width: MIN_SIZE.width - 1, height: 24 },
    ],
  ];
  for (const [name, state, size] of cases)
    expect(
      drawFrame(catalog, state, size, 0, plain).selectedLine,
      name,
    ).toBeUndefined();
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

it("draws a mutation's grid, its plants with their surfaces, or its special rule", () => {
  const draw = (state: State | undefined) =>
    drawFrame(
      catalog,
      state ?? initialState(catalog),
      { width: 120, height: 40 },
      0,
      plain,
    ).lines;
  const lines = draw(screens.greenhouse);
  const grid = lines.findIndex((line) => line.includes('A A B'));
  expect(lines[grid]).toContain('Layout');
  expect(lines[grid + 1]).toContain('B * C');
  expect(lines[grid + 2]).toContain('C D D');
  expect(lines.find((line) => line.includes('Target'))).toContain(
    '* on farmland',
  );
  expect(lines.find((line) => line.includes('Shadevine'))).toMatch(
    /B .*Shadevine .*on farmland .*mutation/,
  );
  expect(lines.find((line) => line.includes('Moonflower'))).toMatch(
    /A .*Moonflower .*on farmland .*base crop/,
  );
  expect(draw(screens.special).join(' ')).toContain(
    'Lonelily spawns in a slot whose 8 surrounding slots are all empty.',
  );
});

it("colours each plant kind's letters, alike in the grid and the table", () => {
  // Tags each run of text with its colour, so a letter's colour can be read back.
  const tagged: Paint = {
    ...plain,
    style: (text, style) => (style.fg ? `<${style.fg}>${text}` : text),
  };
  const { lines } = drawFrame(
    catalog,
    screens.greenhouse ?? initialState(catalog),
    { width: 120, height: 40 },
    0,
    tagged,
  );
  const colourOf = (line: string | undefined, letter: string) =>
    line?.match(new RegExp(`<(#\\w+)>${letter}\\b`))?.[1];
  const grid = lines.find((line) => line.includes('Layout'));
  const moonflower = colourOf(grid, 'A');
  const shadevine = colourOf(grid, 'B');
  expect(moonflower).toBeDefined();
  expect(shadevine).toBeDefined();
  expect(moonflower).not.toBe(shadevine);
  expect(
    colourOf(
      lines.find((line) => line.includes('Shadevine')),
      'B',
    ),
  ).toBe(shadevine);
});

it('marks an item with no way in the palette, but not a mutation, which has its layout', () => {
  const row = (query: string, name: string) =>
    drawFrame(
      catalog,
      after([type(query)]),
      { width: 120, height: 40 },
      0,
      plain,
    ).lines.find((line) => line.includes(name));
  expect(row('enchanted raw chicken', 'Enchanted Raw Chicken')).toContain(
    'no way',
  );
  expect(row('duskbloom', 'Duskbloom')).not.toContain('no way');
});

it("keeps a mutation's whole layout or rule in a short window, whose tables are short", () => {
  const ashwreath = drawFrame(
    catalog,
    after([type('ashwreath'), open]),
    { width: 80, height: 18 },
    0,
    plain,
  ).lines;
  expect(ashwreath.some((line) => line.includes('* on soul sand'))).toBe(true);
  expect(ashwreath.some((line) => line.includes('B on netherrack'))).toBe(true);
  const lonelily = drawFrame(
    catalog,
    screens.special ?? initialState(catalog),
    MIN_SIZE,
    0,
    plain,
  ).lines;
  expect(lonelily.some((line) => line.trim() === '…')).toBe(false);
  expect(lonelily.some((line) => line.includes('empty.'))).toBe(true);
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
    '• 5 × Fly Shard + 5 × Earthworm Shard → 2 · each costs 5 guaranteed shards · plan',
  );
  const fly = drawn(
    after([type('grove shard'), open, { type: 'move', by: 1 }, open]),
  );
  expect(fly).toContain('Fly Shard  ATTRIBUTE_SHARD_FORTUNATE_FARMER;1');
  expect(fly).toContain(
    '• 2 × Grove Shard + 2 × Grove Shard → 1 · each costs 20 guaranteed shards',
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
