import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Snapshot } from '@r0cksolid/emerald-core';
import {
  committedDataDirectory,
  loadItemCatalog,
} from '@r0cksolid/emerald-core/loader';
import { expect, it } from 'vitest';
import { pageOf, rowItems, sectionsOf } from './pages.ts';
import { plain } from './paint.test-helper.ts';
import { visibleRows } from './quest.ts';
import { initialState, reduce, type Action, type State } from './state.ts';
import { drawFrame, MIN_SIZE } from './view.ts';

const catalog = await loadItemCatalog(committedDataDirectory(), null);
const snapshot: Snapshot = JSON.parse(
  await readFile(join(committedDataDirectory(), 'snapshot.json'), 'utf8'),
);

/** Plays actions from the start state on the committed catalog. */
const started = (actions: Action[]) =>
  actions.reduce(
    (state, action) => reduce(catalog, state, action),
    initialState(catalog),
  );

/** Searches for an item by its name, opens it, and draws its page at 80×18. */
function pageAt80x18(id: string): readonly string[] {
  const name = catalog.item(id)?.displayName ?? id;
  const page = started([
    { type: 'type', text: name.toLowerCase() },
    { type: 'open' },
  ]);
  const lines = drawFrame(
    catalog,
    page,
    { width: 80, height: 18 },
    plain,
  ).lines;
  // The id on the title line shows the search opened this item's own page.
  expect(lines.some((line) => line.includes(id))).toBe(true);
  return lines;
}

// Rotten Flesh's first way is a drop from Graveyard Zombie, a tag long enough that cutting
// the panel's line from its end would lose the price.
it("keeps a Gather entry's whole price when its tag is too long for the panel", () => {
  const quest = started([
    { type: 'type', text: 'enchanted rotten flesh' },
    { type: 'open' },
  ]);
  const { lines } = drawFrame(
    catalog,
    quest,
    { width: 120, height: 30 },
    plain,
  );
  const entry = lines.find((line) => line.includes('drop · Graveyard'));
  expect(entry).toMatch(/ · or buy 1\.28k *$/);
});

// The Adaptive Belt and the Starred Adaptive Belt share a name, which the namer tells
// apart by id; the selected row's id must not be added a second time.
it('prints the id of each palette row that shares a name once', () => {
  const { lines } = drawFrame(
    catalog,
    started([{ type: 'type', text: 'adaptive belt' }]),
    { width: 80, height: 24 },
    plain,
  );
  expect(
    lines.flatMap((line) => line.match(/\S*ADAPTIVE_BELT/g)?.join(' ') ?? []),
  ).toEqual(['ADAPTIVE_BELT', 'STARRED_ADAPTIVE_BELT']);
});

// Both of the Kindlebane Dagger's branches need Molten Powder, so they share the plan's
// 5 runs of Amalgamated Crimsonite.
it("shows a shared step's runs at the plan's count, marked shared, on each branch", () => {
  const play = (from: State, actions: Action[]) =>
    actions.reduce((state, action) => reduce(catalog, state, action), from);
  const quest = play(initialState(catalog), [
    { type: 'type', text: 'kindlebane dagger' },
    { type: 'open' },
  ]);
  const { screen } = quest;
  if (screen.kind !== 'quest') throw new Error(`opened a ${screen.kind}`);
  expect(screen.quest.item).toBe('BURSTFIRE_DAGGER');
  const lines = visibleRows(screen.quest, screen.folded).flatMap((row, at) => {
    if (row.node.item !== 'AMALGAMATED_CRIMSONITE_NEW') return [];
    const ways = play(quest, [{ type: 'move', by: at }, { type: 'open' }]);
    return drawFrame(
      catalog,
      ways,
      { width: 120, height: 40 },
      plain,
    ).lines.flatMap((line) => line.match(/need [^│]*/)?.[0].trim() ?? []);
  });
  expect(lines).toEqual([
    'need 8 of 9 · plan: craft · 5 runs (shared)',
    'need 1 of 9 · plan: craft · 5 runs (shared)',
  ]);
});

it("draws every committed mutation's whole layout or rule and its selected row, at every height", () => {
  const heights = Array.from(
    { length: 41 - MIN_SIZE.height },
    (_, index) => MIN_SIZE.height + index,
  );
  // The smallest height at which a layout's table keeps its blank line, rule and titles too.
  const chromeWholeFrom = new Map<string, number>();
  const layouts: string[] = [];
  const problems = snapshot.mutations.flatMap(({ id }) => {
    const page = { ...pageOf(catalog, 'greenhouse', id), cursor: 0, scroll: 0 };
    const state: State = {
      ...initialState(catalog),
      palette: undefined,
      screen: page,
    };
    // A special rule's page has no layout, and may have no table rows to select.
    const layout =
      page.kind === 'greenhouse' && page.greenhouse.answer.kind === 'layout';
    if (layout) layouts.push(id);
    const selects = rowItems(sectionsOf(page)).length > 0;
    return [MIN_SIZE.width, 80].flatMap((width) =>
      heights.flatMap((height) => {
        const { lines, dropped, selectedLine } = drawFrame(
          catalog,
          state,
          { width, height },
          plain,
        );
        const rule = lines.findIndex((line) => line.startsWith('── '));
        if (
          layout &&
          width === 80 &&
          !chromeWholeFrom.has(id) &&
          lines[rule - 1]?.trim() === '' &&
          lines[rule + 1]?.trim().startsWith('Key')
        )
          chromeWholeFrom.set(id, height);
        return [
          dropped === 0 ? '' : `${dropped} dropped`,
          lines.some((line) => line.trim() === '…') ? 'cut' : '',
          !selects || selectedLine !== undefined ? '' : 'no selected row',
        ]
          .filter(Boolean)
          .map((problem) => `${id} at ${width}×${height}: ${problem}`);
      }),
    );
  });
  expect(problems).toEqual([]);
  // The layouts whose table gives up its blank line, rule or titles at the smallest
  // height, by the height it is whole from; every other layout's table is always whole.
  const taller: Record<string, string[]> = {};
  for (const id of layouts) {
    const height = chromeWholeFrom.get(id) ?? 'never';
    if (height !== MIN_SIZE.height) (taller[height] ??= []).push(id);
  }
  expect(taller).toEqual({
    16: ['SNOOZLING', 'PUFFERCLOUD'],
    17: ['PLANTBOY_ADVANCE', 'STOPLIGHT_PETAL'],
  });
});

// Elizabeth sells the Lighter Blue™ Abicase for Bits alone.
it("names a step's currency on its strip, and words the currency as one in its ways", () => {
  const name = catalog.item('ABICASE_BLUE_AQUA')?.displayName ?? '';
  // Moving away and back clears the flash that names the accepted quest.
  const opened: Action[] = [
    { type: 'type', text: name.toLowerCase() },
    { type: 'open' },
    { type: 'move', by: 1 },
    { type: 'move', by: -1 },
  ];
  const quest = started(opened);
  if (quest.screen.kind !== 'quest')
    throw new Error(`opened a ${quest.screen.kind}`);
  expect(quest.screen.quest.item).toBe('ABICASE_BLUE_AQUA');
  const draw = (state: State) =>
    drawFrame(catalog, state, { width: 120, height: 40 }, plain).lines;
  const strip = draw(quest).find((line) => line.includes(' takes '));
  expect(strip).toContain('17,000 Bit');
  const ways = draw(
    started([...opened, { type: 'move', by: 1 }, { type: 'open' }]),
  ).join('\n');
  expect(ways).toContain('need 17,000 · currency');
  expect(ways).not.toContain('raw material');
  expect(ways).not.toContain('No known way');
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

// Each list is longer than its window, and the page and the quest are scrolled to their
// last row, past their tables' titles, so every line a window shows is one of its list's rows.
it.each([
  [
    'the palette',
    started([{ type: 'type', text: 'a' }]),
    'palette',
    // The entries between the box's first rule and its "1 of N" line.
    (lines: readonly string[]) =>
      lines.findIndex((line) => / \d+ of \d+ /.test(line)) -
      lines.findIndex((line) => /├─+┤/.test(line)) -
      1,
  ],
  [
    "Elizabeth's page",
    started([
      { type: 'type', text: 'elizabeth' },
      { type: 'open' },
      { type: 'jump', to: 'last' },
    ]),
    'screen',
    (lines: readonly string[]) =>
      lines.filter((line) => /^[▌ ] {2}\S/.test(line)).length,
  ],
  [
    "the Kindlebane Dagger's quest",
    started([
      { type: 'type', text: 'kindlebane dagger' },
      { type: 'open' },
      { type: 'jump', to: 'last' },
    ]),
    'screen',
    (lines: readonly string[]) =>
      lines.filter((line) => /[☐☒◐]/.test(line)).length,
  ],
  [
    "the Terminator's Enchanted Ender Pearl ways",
    started([
      { type: 'type', text: 'terminator' },
      { type: 'open' },
      { type: 'move', by: 6 },
      { type: 'open' },
    ]),
    'ways',
    // The lines between the overlay's title and its rule.
    (lines: readonly string[]) =>
      lines.findIndex((line) => /├─+┤/.test(line)) -
      lines.findIndex((line) => line.includes('Ways to get it')) -
      1,
  ],
] as const)(
  'reports the page size of %s as the rows it shows, at two heights',
  (_, state, list, rowsOnScreen) => {
    for (const height of [MIN_SIZE.height, 30]) {
      const { lines, pageSizes } = drawFrame(
        catalog,
        state,
        { width: 80, height },
        plain,
      );
      const rows = rowsOnScreen(lines);
      expect(pageSizes[list], `at ${height} lines`).toEqual({
        up: rows,
        down: rows,
      });
    }
  },
);

it("reports no page size for a page without a table, such as a special rule's", () => {
  const lonelily = started([
    { type: 'type', text: 'lonelily' },
    { type: 'open' },
  ]);
  expect(lonelily.screen.kind).toBe('greenhouse');
  const { pageSizes } = drawFrame(
    catalog,
    lonelily,
    { width: 80, height: 24 },
    plain,
  );
  expect(pageSizes.screen).toBeUndefined();
});

it("pages down Star Sentry's two tables in a short window without skipping the row between", () => {
  const size = { width: 80, height: 15 };
  // Each action, then the frame it draws reported back, as the adapter runs them.
  const step = (state: State, action: Action) => {
    const next = reduce(catalog, state, action);
    const frame = drawFrame(catalog, next, size, plain);
    return reduce(catalog, next, { type: 'viewed', frame });
  };
  const actions: Action[] = [
    { type: 'type', text: 'star sentry' },
    { type: 'open' },
    { type: 'move', by: 1 },
  ];
  const onRow1 = actions.reduce(step, initialState(catalog));
  // The window shows rows 0 and 1; the Hunt table's blank line, rule and titles would
  // fill the window that lands on row 3, so row 2 would be drawn in neither.
  expect(drawFrame(catalog, onRow1, size, plain).pageSizes.screen).toEqual({
    up: 2,
    down: 1,
  });
  expect(step(onRow1, { type: 'page', by: 1 }).screen).toMatchObject({
    cursor: 2,
  });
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

/** The first line of a mob page's Where fact, without its label. */
const whereOf = (lines: readonly string[]) =>
  lines
    .find((line) => line.startsWith('  Where '))
    ?.replace(/^ {2}Where +/, '');

// Every Minos Hunter variant has an island in NEU; Golden Jerry has none, so its Where is
// its lore alone.
it("starts each mob variant's Where with its island, and none for one with none", () => {
  const open: Action[] = [
    { type: 'type', text: 'minos hunter' },
    { type: 'open' },
  ];
  const starts = Array.from({ length: 6 }, (_, index) => {
    const page = started([
      ...open,
      ...Array.from({ length: index }, (): Action => ({ type: 'side', by: 1 })),
    ]);
    const { lines } = drawFrame(
      catalog,
      page,
      { width: 80, height: 18 },
      plain,
    );
    return whereOf(lines)?.startsWith('Hub · ');
  });
  expect(starts).toEqual(Array.from({ length: 6 }, () => true));
  expect(whereOf(pageAt80x18('GOLDEN_JERRY_CREATURE'))).not.toContain(' · ');
});

/** Barbarian Duke X's page, drawn `width` columns wide at the smallest height. */
function dukePage(width: number): readonly string[] {
  const page = started([
    { type: 'type', text: 'barbarian duke x' },
    { type: 'open' },
  ]);
  return drawFrame(catalog, page, { width, height: 15 }, plain).lines;
}

it("keeps a mob's island whole at the start of Where at the narrowest window", () => {
  expect(whereOf(dukePage(40))).toMatch(/^Crimson Isle · /);
});

// Agarimoo's Needs wrap over two lines at 40 columns.
it("names a mob's island at the start of its Where, and keeps its Needs whole, at the smallest window", () => {
  const page = started([{ type: 'type', text: 'agarimoo' }, { type: 'open' }]);
  const lines = drawFrame(
    catalog,
    page,
    { width: 40, height: 15 },
    plain,
  ).lines.map((line) => line.trimEnd());
  const where = lines.findIndex((line) => line.startsWith('  Where '));
  expect(lines.slice(where, lines.indexOf('', where))).toEqual([
    '  Where  Hub · Galactose-based heterog',
    '         enous polysaccharide derived…',
    '  Type   Aquatic, Animal',
    '  Needs  Fishing Skill 15 · Chumcap Bu',
    '         cket · Fished from water',
  ]);
});

// Bogged's lore and Needs do not both fit at 40×15.
it("shortens a mob's lore before cutting its Needs at the smallest window", () => {
  const page = started([{ type: 'type', text: 'bogged' }, { type: 'open' }]);
  const lines = drawFrame(
    catalog,
    page,
    { width: 40, height: 15 },
    plain,
  ).lines.map((line) => line.trimEnd());
  const where = lines.findIndex((line) => line.startsWith('  Where '));
  expect(lines.slice(where, lines.indexOf('', where))).toEqual([
    '  Where  Moonglade Marsh · Learn to sw',
    '         im before you learn to dive!…',
    '  Type   Skeletal, Aquatic',
    '  Needs  Fishing Skill 5 · Water · Gal',
    '         atea',
  ]);
});

// NEU gives no chance for Barking Wolf's Muted Bark.
it("marks a drop's odds `?` when the data gives no chance", () => {
  const row = pageAt80x18('BARKING_WOLF_CREATURE').find((line) =>
    line.startsWith('▌  Muted Bark'),
  );
  expect(row).toMatch(/^▌ {2}Muted Bark {2}\? +×1 *$/);
});

it("drops a mob's id before cutting its title, and keeps it when there is room", () => {
  const title = (width: number) =>
    dukePage(width).find((line) => line.includes('Barbarian Duke X'));
  expect(title(60)?.trimEnd()).toBe('  ✕ Barbarian Duke X  Miniboss · Lv 486');
  expect(title(120)).toMatch(
    /^ {2}✕ Barbarian Duke X {2}Miniboss · Lv 486 +BARBARIAN_DUKE_X_MINIBOSS $/,
  );
});

// Sanger's NEU file gives an island and no coordinates; the Combat Merchant's
// (`ADVENTURER_NPC`) gives both.
it("names an NPC's island before its lore, and its coordinates when the data has them", () => {
  const island = (id: string) =>
    pageAt80x18(id)
      .find((line) => line.includes('Island'))
      ?.trim();
  expect(island('SANGER_NPC')).toBe('Island  Torrhus Canyon');
  expect(island('ADVENTURER_NPC')).toBe('Island  Hub · -50, 69, -67');
});

it("names a seller's island in the ways overlay as `emerald ways` does", () => {
  const ways = started([
    { type: 'type', text: 'badger shard' },
    { type: 'open' },
    { type: 'open' },
  ]);
  const { lines } = drawFrame(catalog, ways, { width: 120, height: 40 }, plain);
  expect(
    lines.some((line) =>
      line.includes('• Sanger · Torrhus Canyon: 500,000 coins'),
    ),
  ).toBe(true);
});
