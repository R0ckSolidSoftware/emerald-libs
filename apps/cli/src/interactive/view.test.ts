import { expect, it, vi } from 'vitest';
import {
  catalog,
  catalogIn,
  catalogOfCrafts,
  SHARD,
  waysOf,
} from './fixture.test-helper.ts';
import { plain } from './paint.test-helper.ts';
import { initialState, reduce } from './state.ts';
import type { Action, State } from './state.ts';
import { themed } from './theme.ts';
import type { Paint } from './theme.ts';
import { drawFrame, MIN_SIZE } from './view.ts';
import type { Frame } from './view.ts';
import { kitOf } from './view/kit.ts';

const after = (actions: Action[]) =>
  actions.reduce<State>(
    (state, action) => reduce(catalog, state, action),
    initialState(catalog),
  );
const type = (text: string): Action => ({ type: 'type', text });
const open: Action = { type: 'open' };
const move = (by: number): Action => ({ type: 'move', by });
const search: Action = { type: 'search' };
const last: Action = { type: 'jump', to: 'last' };
const right: Action = { type: 'side', by: 1 };
/** Tiger's last variant, whose quest is the fixture's longest checklist. */
const longQuest = [type('tiger'), right, right, right, right, open];
/** Nine items opened, one more than the palette keeps as recent quests. */
const nineOpened = [
  'tiger',
  'zealot',
  'mine merchant',
  'enchanted raw chicken',
  'duskbloom',
  'lonelily',
  'grove shard',
  'refined diamond',
  'acacia',
].flatMap((query) => [search, type(query), open]);

/** States whose surface in front has a selected row. */
const selecting: Record<string, State> = {
  home: initialState(catalog),
  quest: after([type('tiger'), open]),
  counting: after([...longQuest, type('999999999999999.999999')]),
  palette: after([type('tiger'), open, search, type('zea')]),
  mob: after([type('zealot'), open]),
  npc: after([type('mine merchant'), open]),
  noWay: after([type('enchanted raw chicken'), open]),
  greenhouse: after([type('duskbloom'), open]),
  questLastRow: after([...longQuest, last]),
  pageLastRow: after([type('zealot'), open, last]),
  paletteMany: after([type('tiger'), open, search, type('a')]),
  paletteLastRow: after([type('tiger'), open, search, type('a'), last]),
  paletteRecent: after([...nineOpened, search]),
  ways: after([type('tiger'), open, open]),
  fusion: after([type('grove shard'), open, last, open]),
  waysEnd: after([type('refined diamond'), open, last, open, last]),
};
/** States with none: a page with no table, a search that finds nothing. */
const unselected: Record<string, State> = {
  special: after([type('lonelily'), open]),
  paletteNothing: after([type('tiger'), open, search, type('qqqzzz')]),
};
const screens = { ...selecting, ...unselected };

/** What breaks drawFrame's rule in a frame of a window `size`; empty when it holds. */
function broken(
  frame: Frame,
  size: { readonly width: number; readonly height: number },
  selects: boolean,
): string[] {
  const { selectedLine } = frame;
  const inWindow =
    selectedLine !== undefined &&
    selectedLine >= 0 &&
    selectedLine < size.height;
  return [
    frame.lines.length === size.height ? '' : `${frame.lines.length} lines`,
    frame.lines.every((line) => plain.width(line) === size.width)
      ? ''
      : 'a line of another width',
    frame.dropped === 0 ? '' : `${frame.dropped} rows dropped`,
    selects
      ? inWindow
        ? ''
        : `selected line ${selectedLine} not in the window`
      : selectedLine === undefined
        ? ''
        : `selected line ${selectedLine} on a state with none`,
  ].filter((problem) => problem !== '');
}

it('draws every screen and overlay whole, at every height from the smallest up', () => {
  const states = [
    ...Object.entries(selecting).map(([name, state]) => ({
      name,
      state,
      selects: true,
    })),
    ...Object.entries(unselected).map(([name, state]) => ({
      name,
      state,
      selects: false,
    })),
  ];
  const heights = Array.from(
    { length: 41 - MIN_SIZE.height },
    (_, index) => MIN_SIZE.height + index,
  );
  const problems = states.flatMap(({ name, state, selects }) =>
    [MIN_SIZE.width, 41, 80, 109, 110, 200].flatMap((width) =>
      heights.flatMap((height) =>
        broken(
          drawFrame(catalog, state, { width, height }, plain),
          { width, height },
          selects,
        ).map((problem) => `${name} at ${width}×${height}: ${problem}`),
      ),
    ),
  );
  expect(problems).toEqual([]);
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
  [
    'the quest checklist',
    after([type('tiger'), open, move(1), move(-1)]),
    'Raw Chicken',
  ],
  ["a page's table", after([type('zealot'), open, move(2)]), 'Diamonite'],
  [
    'the ways overlay',
    after([type('emerald'), open, open, move(1)]),
    'Zealot (Special)',
  ],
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
    plain,
  );
  expect(dropped).toBe(0);
  // The first line that shows the row's text, so not the strip under the checklist or table.
  expect(selectedLine).toBe(lines.findIndex((line) => line.includes(text)));
});

it("reports a page's size as its table rows, not their rules, titles or blank lines", () => {
  // Three drops and two hunting methods, in two tables that both fit.
  const { pageSizes } = drawFrame(
    catalog,
    after([type('zealot'), open]),
    { width: 80, height: 40 },
    plain,
  );
  expect(pageSizes.screen).toEqual({ up: 5, down: 5 });
});

it("shows a mob's type as its Type, not in its Where", () => {
  // Zombie's lore opens `Mob Type: Undead`.
  const lines = drawFrame(
    catalog,
    after([type('zombie monster'), open]),
    { width: 80, height: 24 },
    plain,
  ).lines.map((line) => line.trimEnd());
  const where = lines.findIndex((line) => line.startsWith('  Where '));
  expect(lines.slice(where, lines.indexOf('', where))).toEqual([
    '  Where  Brains. Found on Private Islands.',
    '  Type   Undead',
  ]);
});

it('reports no selected line where the surface in front has none in view', () => {
  const quest = after([type('tiger'), open]);
  const cases: [string, State, { width: number; height: number }][] = [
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
  for (const [name, state, size] of cases) {
    expect(
      drawFrame(catalog, state, size, plain).selectedLine,
      name,
    ).toBeUndefined();
  }
});

it('asks for a larger window below the smallest, keeping where the overlay was scrolled', () => {
  const { screen } = screens.ways ?? initialState(catalog);
  if (screen.kind !== 'quest' || !screen.ways) {
    throw new Error('The ways overlay did not open over a quest.');
  }
  const scrolled: State = {
    ...initialState(catalog),
    palette: undefined,
    screen: { ...screen, scroll: 5, ways: { ...screen.ways, scroll: 3 } },
  };
  for (const [columns, rows] of [
    [6, 24],
    [80, 14],
    [MIN_SIZE.width - 1, MIN_SIZE.height],
  ] as const) {
    const frame = drawFrame(
      catalog,
      scrolled,
      { width: columns, height: rows },
      plain,
    );
    expect(frame.lines).toHaveLength(rows);
    expect(frame).toMatchObject({ scroll: 5, waysScroll: 3 });
  }
  expect(
    drawFrame(catalog, scrolled, { width: 80, height: 14 }, plain).lines[0],
  ).toContain('40 × 15 is the smallest window.');
  // `q` can mean something else to what is hidden, so the way out is named.
  expect(
    drawFrame(catalog, scrolled, { width: 80, height: 14 }, plain).lines[1],
  ).toContain('Ctrl+C quits.');
  // The size stays readable where the line is cut.
  expect(
    drawFrame(catalog, scrolled, { width: 12, height: 5 }, plain).lines[0],
  ).toContain('40 × 15');
});

it('marks an incomplete NPC offer rather than pricing it as complete', () => {
  const { lines } = drawFrame(
    catalog,
    screens.npc ?? initialState(catalog),
    { width: 120, height: 40 },
    plain,
  );
  // The fixture's Diamonite offer names an item the snapshot lacks.
  const row = lines.find((line) => line.includes('Diamonite'));
  expect(row).toContain('incomplete');
});

it("says a drop's odds are unknown when its count can be zero, on its page and in its ways", () => {
  const drawn = (state: State) =>
    drawFrame(catalog, state, { width: 120, height: 40 }, plain).lines;
  // Zealot's Diamonite drop rolls 100% for a count from 0 to 2.
  const row = drawn(screens.mob ?? initialState(catalog)).find((line) =>
    line.includes('Diamonite'),
  );
  expect(row).toContain('odds unknown');
  expect(row).not.toContain('100%');
  const ways = drawn(after([type('diamonite'), open, last, open])).join('\n');
  expect(ways).toContain('Zealot Lv 55: odds unknown, ×0–2');
  expect(ways).not.toContain('100%');
});

it('styles way text only through its paint, even where the terminal takes colour', () => {
  // Node's styleText honours FORCE_COLOR, so text styled around the paint would carry escapes.
  vi.stubEnv('FORCE_COLOR', '1');
  try {
    const escape = String.fromCharCode(27);
    for (const state of [screens.ways, screens.fusion, screens.waysEnd]) {
      const { lines } = drawFrame(
        catalog,
        state ?? initialState(catalog),
        { width: 120, height: 40 },
        plain,
      );
      expect(lines.filter((line) => line.includes(escape))).toEqual([]);
    }
  } finally {
    vi.unstubAllEnvs();
  }
  // Notes and tags take the theme's colours instead.
  const tagged: Paint = {
    ...plain,
    style: (text, style) => (style.fg ? `<${style.fg}>${text}` : text),
  };
  const t = themed(tagged);
  const drawn = (state: State | undefined) =>
    drawFrame(
      catalog,
      state ?? initialState(catalog),
      { width: 200, height: 60 },
      tagged,
    ).lines.join('\n');
  expect(drawn(screens.waysEnd)).toContain(t.muted('Requires: HotM 2'));
  expect(drawn(after([...longQuest, last, open]))).toContain(
    t.tag('[upgrade]'),
  );
});

it("names a step's coins on its strip", () => {
  // The Mine Merchant sells an Enchanted Diamond Block for coins alone.
  const { lines } = drawFrame(
    catalog,
    after([type('enchanted diamond block'), open, move(1), move(-1)]),
    { width: 120, height: 40 },
    plain,
  );
  const strip = lines.find((line) => line.includes(' takes '));
  expect(strip).toContain('204,800 coins');
  expect(strip).not.toContain('takes nothing');
});

// Top takes Mid and Shared, and Mid takes Shared too, so ticking Mid leaves Top's part.
it('draws what is left of a row a tick partly covers, and a row it wholly covers as covered', () => {
  const crafts = catalogOfCrafts(
    new Map([
      ['TOP', ['MID', 'SHARED']],
      ['MID', ['SHARED', 'BASE']],
      ['SHARED', ['ORE']],
    ]),
  );
  const quest = [type('TOP'), open].reduce(
    (state, action) => reduce(crafts, state, action),
    initialState(crafts),
  );
  if (quest.screen.kind !== 'quest') {
    throw new Error(`opened a ${quest.screen.kind}`);
  }
  const { rows } = quest.screen.quest;
  const mid = rows.findIndex((row) => row.item === 'MID');
  const shared = rows.findIndex((row) => row.item === 'SHARED');
  // Ticking moves the selection on, so the last move lands back on Shared.
  const ticked = [move(mid), type('x'), move(shared - mid - 1)].reduce(
    (state, action) => reduce(crafts, state, action),
    quest,
  );
  const { lines } = drawFrame(
    crafts,
    ticked,
    { width: 120, height: 40 },
    plain,
  );
  const row = (item: string) =>
    lines.find((line) => line.includes(`× ${item} `)) ?? '';
  expect(row('SHARED')).toContain('1× SHARED of 2');
  expect(row('BASE')).toMatch(/1× BASE .*covered/);
  expect(lines.some((line) => line.includes('for MID, TOP'))).toBe(true);
  // The strip under the checklist names what Shared's run left takes, not its plan's two.
  expect(lines.some((line) => line.includes('SHARED takes 1 ORE'))).toBe(true);
  // Ticking Shared then confirms the one that was left, not the plan's two.
  const confirmed = drawFrame(
    crafts,
    reduce(crafts, ticked, type('x')),
    { width: 120, height: 40 },
    plain,
  ).lines;
  expect(confirmed.some((line) => line.includes('SHARED ×1 crafted'))).toBe(
    true,
  );
});

// The same quest: ticking Mid leaves one Shared of the plan's two, and covers Base.
it("words the ways overlay's count and the untick flash by what is left", () => {
  const crafts = catalogOfCrafts(
    new Map([
      ['TOP', ['MID', 'SHARED']],
      ['MID', ['SHARED', 'BASE']],
      ['SHARED', ['ORE']],
    ]),
  );
  const quest = [type('TOP'), open].reduce(
    (state, action) => reduce(crafts, state, action),
    initialState(crafts),
  );
  if (quest.screen.kind !== 'quest') {
    throw new Error(`opened a ${quest.screen.kind}`);
  }
  const at = (item: string) =>
    quest.screen.kind === 'quest'
      ? quest.screen.quest.rows.findIndex((row) => row.item === item)
      : -1;
  const draw = (actions: Action[]) =>
    drawFrame(
      crafts,
      actions.reduce((state, action) => reduce(crafts, state, action), quest),
      { width: 120, height: 40 },
      plain,
    ).lines.join('\n');
  // Ticking moves the selection on, so each later move counts from the row after.
  const tickMid = [move(at('MID')), type('x')];
  const onShared = [...tickMid, move(at('SHARED') - at('MID') - 1)];
  const onBase = [...tickMid, move(at('BASE') - at('MID') - 1)];

  expect(draw([...onShared, open])).toMatch(/plan needs 2 · .* · 1 left /);
  const unticked = draw([move(at('SHARED')), open]);
  expect(unticked).toContain('plan needs 2 · ');
  expect(unticked).not.toMatch(/plan needs 2 · .* left/);
  expect(draw([...onBase, type('x'), move(-1), type('x')])).toContain(
    'BASE unticked, still covered',
  );
  expect(draw([...tickMid, move(-1), type('x')])).toContain(
    'MID back on the list',
  );
});

it("draws a mutation's grid, its plants with their surfaces, or its special rule", () => {
  const draw = (state: State | undefined) =>
    drawFrame(
      catalog,
      state ?? initialState(catalog),
      { width: 120, height: 40 },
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
      plain,
    ).lines.find((line) => line.includes(name));
  expect(row('enchanted raw chicken', 'Enchanted Raw Chicken')).toContain(
    'no way',
  );
  expect(row('duskbloom', 'Duskbloom')).not.toContain('no way');
});

/** The palette's frame, drawn wide enough for every hint. */
const paletteText = (state: State) =>
  drawFrame(catalog, state, { width: 120, height: 40 }, plain).lines.join('\n');

it.each([
  ['zealot', 'mob', 'open mob'],
  ['mine merchant', 'npc', 'open NPC'],
  ['ashwreath', 'greenhouse', 'open mutation'],
  ['enchanted raw chicken', 'noWay', 'open item'],
  ['refined diamond', 'quest', 'start quest'],
] as const)(
  "names the screen Enter opens in the palette's hint: %s",
  (query, screen, label) => {
    const typed = after([type(query)]);
    // The palette's own hint, and the start screen's under it.
    expect(paletteText(typed).split(`⏎  ${label}`)).toHaveLength(3);
    expect(reduce(catalog, typed, open).screen.kind).toBe(screen);
  },
);

it("names, on every page row's strip, the item Enter opens from it", () => {
  const { named } = kitOf(catalog, plain);
  const itemOf = ({ screen }: State) => {
    switch (screen.kind) {
      case 'home':
        return undefined;
      case 'quest':
        return screen.quest.item;
      case 'mob':
        return screen.mob.id;
      case 'npc':
        return screen.npc.id;
      case 'noWay':
        return screen.page.id;
      case 'greenhouse':
        return screen.greenhouse.id;
    }
  };
  const pages = [
    after([type('zealot'), open]),
    after([type('zealot'), open, right]),
    after([type('mine merchant'), open]),
    after([type('enchanted raw chicken'), open]),
    after([type('duskbloom'), open]),
  ];
  const mismatches = pages.flatMap((page) => {
    const rows = reduce(catalog, page, last).screen;
    const count = rows.kind === 'home' ? 0 : rows.cursor + 1;
    return Array.from({ length: count }, (_, row) => {
      const at = reduce(catalog, page, move(row));
      const { lines } = drawFrame(
        catalog,
        at,
        { width: 120, height: 40 },
        plain,
      );
      const strip = lines.at(-2) ?? '';
      const entered = itemOf(reduce(catalog, at, open)) ?? '';
      return strip.startsWith(`  ${named(entered)} `)
        ? []
        : [
            `${itemOf(page)} row ${row}: strip "${strip.trim()}", Enter opens ${entered}`,
          ];
    }).flat();
  });
  expect(mismatches).toEqual([]);
});

it('keeps a count typed after an item for a quest only', () => {
  const mutation = after([type('ashwreath x2')]);
  expect(paletteText(mutation)).not.toContain('×2');
  expect(reduce(catalog, mutation, open).opened).toMatchObject([
    { id: 'ASHWREATH', count: 1 },
  ]);
  expect(paletteText(after([type('refined diamond x2')]))).toContain(
    'start quest ×2',
  );
  // Only the selected row repeats the typed count.
  expect(paletteText(after([type('diamond x2')]))).toMatch(
    /│ {3}\S.* {2}item │/,
  );
  // A recent quest reopens at the count it was started with.
  expect(
    paletteText(after([type('refined diamond x2'), open, search])),
  ).toContain('start quest ×2');
});

it("shows a quest's progress on its palette row, and that Enter resumes it", () => {
  const ticked = [type('tiger x2'), right, open, type('x'), search];
  for (const again of [ticked, [...ticked, type('tiger'), right]]) {
    const text = paletteText(after(again));
    expect(text).toMatch(/Tiger .*×2 1\/3 pet/);
    expect(text).toContain('resume quest ×2');
  }
});

it('shows a number being typed in its row, then the count in hand and what is left', () => {
  const lines = (...actions: Action[]) =>
    drawFrame(
      catalog,
      after([...longQuest, ...actions]),
      { width: 80, height: 30 },
      plain,
    ).lines.map((line) => line.trim());
  const typing = lines(type('100'));
  expect(typing).toContain('▌ ✎ 100  of 128× Raw Chicken');
  expect(typing.at(-1)).toBe('⏎  save   esc  cancel');
  const saved = lines(type('100'), open);
  expect(saved.join('\n')).toMatch(/◐ 28× Raw Chicken of 128 /);
  expect(saved).toContain('▌     100 in hand · for Tiger · Common');
  expect(saved.at(-2)).toBe('◐ Raw Chicken 100 in hand · 28 left');
  expect(paletteText(after([...longQuest, type('9'), open, search]))).toMatch(
    /Tiger .* 0\/7 pet[^]*resume quest/,
  );
});

it('fits the question that starts a quest over in the smallest window', () => {
  const asked = (keys: string) =>
    drawFrame(catalog, after([...longQuest, type(keys)]), MIN_SIZE, plain)
      .lines;
  expect(asked('xr').at(-2)?.trim()).toBe('Start over? It unticks 1 row.');
  const counted = after([...longQuest, type('x9'), move(0), type('r')]);
  const { lines } = drawFrame(catalog, counted, MIN_SIZE, plain);
  expect(lines.at(-2)?.trim()).toBe('Start over? It clears 2 rows.');
  expect(lines.at(-1)?.trim()).toBe('⏎  start over   esc  cancel');
});

it("keeps a mutation's whole layout or rule in a short window, whose tables are short", () => {
  const ashwreath = drawFrame(
    catalog,
    after([type('ashwreath'), open]),
    { width: 80, height: 18 },
    plain,
  ).lines;
  expect(ashwreath.some((line) => line.includes('* on soul sand'))).toBe(true);
  expect(ashwreath.some((line) => line.includes('B on netherrack'))).toBe(true);
  const lonelily = drawFrame(
    catalog,
    screens.special ?? initialState(catalog),
    MIN_SIZE,
    plain,
  ).lines;
  expect(lonelily.some((line) => line.trim() === '…')).toBe(false);
  expect(lonelily.some((line) => line.includes('empty.'))).toBe(true);
});

it('reports the lines of a Greenhouse layout too tall for the window, still drawing the selected row', () => {
  const { screen } = selecting.greenhouse ?? initialState(catalog);
  if (
    screen.kind !== 'greenhouse' ||
    screen.greenhouse.answer.kind !== 'layout'
  ) {
    throw new Error('Duskbloom did not open its layout.');
  }
  const { answer } = screen.greenhouse;
  const [plant] = answer.plants;
  if (!plant) {
    throw new Error('Duskbloom places no plant.');
  }
  // One more plant nine rows below the target makes the grid 11 rows tall.
  const tall: State = {
    ...initialState(catalog),
    palette: undefined,
    screen: {
      ...screen,
      greenhouse: {
        ...screen.greenhouse,
        answer: {
          ...answer,
          plants: [...answer.plants, { ...plant, z: answer.target.z + 9 }],
        },
      },
    },
  };
  const { lines, dropped, selectedLine } = drawFrame(
    catalog,
    tall,
    MIN_SIZE,
    plain,
  );
  // 9 rows between the title and the foot: the selected row, 7 grid rows and an
  // ellipsis, so the last 4 of the 11 grid rows and the Target line are lost.
  expect(dropped).toBe(5);
  expect(selectedLine).toBeDefined();
  expect(lines).toHaveLength(MIN_SIZE.height);
});

it("lists a shard's fusion options in its ways overlay, marking the pair it fuses", () => {
  // The Grove Shard fuses from the Fly Shard below it, which is hunted.
  const drawn = (state: State | undefined) =>
    drawFrame(
      catalog,
      state ?? initialState(catalog),
      { width: 160, height: 60 },
      plain,
    ).lines.join('\n');
  expect(drawn(screens.fusion)).toContain(
    // The overlay is at most 100 columns wide, and this test's paint wraps mid-word.
    '• 5 × Fly Shard + 5 × Earthworm Shard → 2 · each costs 5 guaranteed shards · plan',
  );
  const fly = drawn(
    waysOf(catalog, 'grove shard', (row) => row.item === SHARD),
  );
  expect(fly).toContain('Fly Shard  ATTRIBUTE_SHARD_FORTUNATE_FARMER;1');
  expect(fly).toContain(
    '• 2 × Grove Shard + 2 × Grove Shard → 1 · each costs 20 guaranteed shards',
  );
  expect(fly).not.toContain('· plan');
});

it('names a pet with its rarity where it is what a row is for, and on a ticked or covered row', () => {
  const drawn = (state: State) =>
    drawFrame(catalog, state, { width: 120, height: 40 }, plain).lines.map(
      (line) => line.trim(),
    );
  const quest = after(longQuest);
  expect(drawn(quest)).toContain('for Tiger · Uncommon');
  // The quest's own item covers every other row.
  const done = drawn(
    [last, type('x')].reduce(
      (state, action) => reduce(catalog, state, action),
      quest,
    ),
  );
  expect(done.some((line) => line.includes('✓ 1× Tiger · Epic'))).toBe(true);
  expect(done.some((line) => line.includes('☒ 1× Tiger · Legendary'))).toBe(
    true,
  );
});

it('counts one step and one material as one', () => {
  const crafts = catalogOfCrafts(new Map([['TOP', ['ORE']]]));
  const quest = [type('TOP'), open].reduce(
    (state, action) => reduce(crafts, state, action),
    initialState(crafts),
  );
  const { lines } = drawFrame(crafts, quest, { width: 120, height: 40 }, plain);
  const text = lines.join('\n');
  expect(text).toMatch(/▣ 1 step {2}·/);
  expect(text).toMatch(/◇ 1 material /);
  expect(text).toContain('0/2 objectives');
});

it('labels the quest totals as base values', () => {
  const { lines } = drawFrame(
    catalog,
    screens.quest ?? initialState(catalog),
    { width: 160, height: 40 },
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
      plain,
    );
    // The fixture's Acacia Minions are tiers I, II, III and V.
    expect(lines.find((line) => line.includes('Acacia Minion'))).toContain(
      range,
    );
  },
);
