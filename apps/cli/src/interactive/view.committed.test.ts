import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createItemCatalog, itemPlan } from '@r0cksolid/emerald-core';
import type { Meta, Snapshot } from '@r0cksolid/emerald-core';
import {
  committedDataDirectory,
  loadItemCatalog,
} from '@r0cksolid/emerald-core/loader';
import { expect, it } from 'vitest';
import { needsOf } from '../format-plan.ts';
import { pageOf, rowItems, sectionsOf } from './pages.ts';
import { plain } from './paint.test-helper.ts';
import { waysOf } from './fixture.test-helper.ts';
import { initialState, reduce } from './state.ts';
import type { Action, State } from './state.ts';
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

// Rotten Flesh's first way is a drop from Graveyard Zombie, a tag long enough with its buy
// price that at 60 columns it no longer fits beside the name.
it("prices buying a material's count on its row, and keeps its name whole when the tag does not fit", () => {
  const quest = started([
    { type: 'type', text: 'enchanted rotten flesh' },
    { type: 'open' },
  ]);
  const entry = (width: number) =>
    drawFrame(catalog, quest, { width, height: 30 }, plain).lines.find((line) =>
      line.includes('× Rotten'),
    );
  expect(entry(120)).toMatch(/× Rotten Flesh .* · or buy 1\.28k *$/);
  expect(entry(60)).toMatch(/× Rotten Flesh *$/);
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

it('writes one of a thing as one, on a quest and on an NPC page', () => {
  const quest = (text: string) =>
    drawFrame(
      catalog,
      started([{ type: 'type', text }, { type: 'open' }]),
      { width: 120, height: 40 },
      plain,
    ).lines.join('\n');
  expect(quest('refined diamond')).toContain('◇ 1 material ');
  expect(quest('STICK')).toContain('▣ 1 step ');
  // The Mining Merchant sells a Stick for one coin.
  expect(pageAt80x18('MINING_MERCHANT_NPC').join('\n')).toMatch(/ 1 coin\s/);
});

it('prints a fractional price whole on a quest and on an NPC page', async () => {
  const meta: Meta = JSON.parse(
    await readFile(
      join(committedDataDirectory(), 'snapshot.meta.json'),
      'utf8',
    ),
  );
  const priced = createItemCatalog({
    snapshot: {
      ...snapshot,
      recipes: snapshot.recipes.map((recipe) =>
        recipe.kind === 'npc' && recipe.output === 'STICK'
          ? { ...recipe, costs: [{ kind: 'coins', amount: 1.00000000001 }] }
          : recipe,
      ),
    },
    meta,
  });
  // Moving the cursor clears what opening the quest says on the strip.
  const actions = (text: string): Action[] => [
    { type: 'type', text },
    { type: 'open' },
    { type: 'move', by: 1 },
    { type: 'move', by: -1 },
  ];
  const drawn = (text: string) =>
    drawFrame(
      priced,
      actions(text).reduce(
        (state, action) => reduce(priced, state, action),
        initialState(priced),
      ),
      { width: 120, height: 40 },
      plain,
    ).lines.join('\n');
  const quest = drawn('STICK');
  expect(quest).toContain('◎ 1.00000000001 base coins left');
  expect(quest).toContain('takes 1.00000000001 coins');
  expect(drawn('MINING_MERCHANT_NPC')).toContain('1.00000000001 coins');
});

it("prints an item page's id once, whether or not the item shares its name", () => {
  const title = (id: string) =>
    drawFrame(
      catalog,
      started([{ type: 'type', text: id }, { type: 'open' }]),
      { width: 80, height: 18 },
      plain,
    ).lines[2] ?? '';
  // Another item is named Enchanted Clock, so the title itself holds the id.
  expect(catalog.sharesName('ENCHANTED_CLOCK')).toBe(true);
  expect(title('ENCHANTED_CLOCK').split('ENCHANTED_CLOCK')).toHaveLength(2);
  expect(catalog.sharesName('AGATHA_COUPON')).toBe(false);
  expect(title('AGATHA_COUPON').split('AGATHA_COUPON')).toHaveLength(2);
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
    if (layout) {
      layouts.push(id);
    }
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
        ) {
          chromeWholeFrom.set(id, height);
        }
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
    if (height !== MIN_SIZE.height) {
      (taller[height] ??= []).push(id);
    }
  }
  expect(taller).toEqual({
    16: ['SNOOZLING', 'PUFFERCLOUD'],
    17: ['PLANTBOY_ADVANCE', 'STOPLIGHT_PETAL'],
  });
});

// Elizabeth sells the Lighter Blue™ Abicase for Bits alone.
it("names a step's currency on its strip, and words the currency as one in its ways", () => {
  const name = catalog.item('ABICASE_BLUE_AQUA')?.displayName ?? '';
  // Jumping to the quest's own step, its last row, clears the flash that names the quest.
  const opened: Action[] = [
    { type: 'type', text: name.toLowerCase() },
    { type: 'open' },
    { type: 'jump', to: 'last' },
  ];
  const quest = started(opened);
  if (quest.screen.kind !== 'quest') {
    throw new Error(`opened a ${quest.screen.kind}`);
  }
  expect(quest.screen.quest.item).toBe('ABICASE_BLUE_AQUA');
  const draw = (state: State) =>
    drawFrame(catalog, state, { width: 120, height: 40 }, plain).lines;
  const strip = draw(quest).find((line) => line.includes(' takes '));
  expect(strip).toContain('17,000 Bit');
  const ways = draw(
    waysOf(catalog, name.toLowerCase(), (row) => row.kind === 'currency'),
  ).join('\n');
  expect(ways).toContain('plan needs 17,000 · currency');
  expect(ways).not.toContain('raw material');
  expect(ways).not.toContain('No known way');
});

it('opens a book only the Enchantment Table lists as an item without a way, its row kept', () => {
  const opened = started([
    { type: 'type', text: 'dragon tracer v' },
    { type: 'open' },
  ]);
  const page = drawFrame(
    catalog,
    opened,
    { width: 80, height: 18 },
    plain,
  ).lines.join('\n');
  expect(page).toContain('AIMING;5');
  expect(page).toContain('No known way');
  expect(page).toContain('Enchantment Table · on gear, not as a book');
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

it("pages down the Terminator's checklist past the Make heading without skipping the row before it", () => {
  const size = { width: 80, height: 15 };
  const step = (state: State, action: Action) => {
    const next = reduce(catalog, state, action);
    const frame = drawFrame(catalog, next, size, plain);
    return reduce(catalog, next, { type: 'viewed', frame });
  };
  const actions: Action[] = [
    { type: 'type', text: 'terminator' },
    { type: 'open' },
    ...Array.from({ length: 8 }, (): Action => ({ type: 'move', by: 1 })),
  ];
  const onRow8 = actions.reduce(step, initialState(catalog));
  // Soul String is the last Gather row; the blank line and heading over Make would fill
  // the window a full page lands in, so Soul String would be drawn in neither.
  const drawn = [onRow8, step(onRow8, { type: 'page', by: 1 })].flatMap(
    (state) => drawFrame(catalog, state, size, plain).lines,
  );
  expect(drawn.some((line) => line.includes('× Soul String'))).toBe(true);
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

// The Terminator is its quest's last row, and its step takes five inputs.
it('counts the one objective of a quest with one row as one', () => {
  const quest = started([{ type: 'type', text: 'tnt' }, { type: 'open' }]);
  const { lines } = drawFrame(catalog, quest, { width: 80, height: 24 }, plain);
  expect(lines.join('\n')).toMatch(/0\/1 objective(?!s)/);
});

it("keeps the selected step's requirement whole in the narrowest window", () => {
  const quest = started([
    { type: 'type', text: 'terminator' },
    { type: 'open' },
    { type: 'jump', to: 'last' },
  ]);
  const strip = drawFrame(catalog, quest, MIN_SIZE, plain).lines.at(-2);
  expect(strip).toMatch(/^ {2}⚑ Enderman Slayer 7 {2}Terminator/);
});

it("lists the quest's needs over Gather as far as the window holds them, back in view on the first row", () => {
  const step = (height: number) => (state: State, action: Action) => {
    const next = reduce(catalog, state, action);
    const frame = drawFrame(catalog, next, { width: 80, height }, plain);
    return reduce(catalog, next, { type: 'viewed', frame });
  };
  /** The lines between the checklist's rule and its Gather heading. */
  const needs = (height: number, actions: readonly Action[] = []) => {
    const opened: Action[] = [
      { type: 'type', text: 'terminator' },
      { type: 'open' },
      ...actions,
    ];
    const state = opened.reduce(step(height), initialState(catalog));
    const lines = drawFrame(
      catalog,
      state,
      { width: 80, height },
      plain,
    ).lines.map((line) => line.trim());
    return lines.slice(
      lines.findIndex((line) => line.startsWith('──')) + 1,
      lines.indexOf('Gather'),
    );
  };
  const plan = itemPlan(catalog, 'TERMINATOR');
  const whole = needs(40);
  expect(whole[0]).toBe('Needs');
  expect(whole.slice(1, -1).join(' · ').replace('⚑ ', '')).toBe(
    needsOf(plan.steps).join(' · '),
  );
  // Down to the end by pages and back, the first row brings the section with it.
  const page = (by: 1 | -1): Action[] =>
    Array.from({ length: 8 }, () => ({ type: 'page', by }));
  expect(needs(40, [...page(1), ...page(-1)])).toEqual(whole);
  // One line fits at 17, none at the smallest height.
  const [heading, only, ...rest] = needs(17);
  expect([heading, rest]).toEqual(['Needs', ['']]);
  expect(only).toMatch(/^⚑ .* · \+\d+ more$/);
  expect(needs(MIN_SIZE.height)).toEqual([]);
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
    '  Where   Moonglade Marsh · Learn to …',
    '  Type    Skeletal, Aquatic',
    '  Health  ♡ 3,000',
    '  Needs   Fishing Skill 5 · Water · Ga',
    '          latea',
  ]);
});

// Sphinx's types take several lines at 40 columns.
it("shortens a mob's types before cutting its Health at the smallest window", () => {
  const page = started([{ type: 'type', text: 'sphinx' }, { type: 'open' }]);
  const { lines } = drawFrame(catalog, page, { width: 40, height: 15 }, plain);
  expect(lines.join('\n')).toContain('♡ 40,000,000');
});

it("gives up the blank line above the drops before a mob's Needs at the smallest window", () => {
  const page = started([
    { type: 'type', text: 'magma slug' },
    { type: 'open' },
  ]);
  const { lines } = drawFrame(catalog, page, { width: 40, height: 15 }, plain);
  const text = lines.join('\n');
  expect(text).toContain('♡ 500,000');
  expect(text).toContain('Fishing Skill 27');
  expect(text).toContain('▌');
});

// A dungeon mob has a health per floor. Crypt Dreadlord's page on the wiki puts two of its
// healths on floor V and none on IV, so it has neither.
it("states a mob's health, by floor for a dungeon mob, and none the wiki doesn't settle", () => {
  const healthOf = (id: string) => {
    const lines = pageAt80x18(id).map((line) => line.trim());
    const from = lines.findIndex((line) => line.startsWith('Health '));
    return from < 0
      ? undefined
      : lines.slice(from, lines.indexOf('', from)).join(' ');
  };
  expect(healthOf('REINDRAKE_SC')).toMatch(/^Health +♡ 2,500 hits Needs/);
  expect(healthOf('CRYPT_DREADLORD_MONSTER')).toMatch(
    /♡ Entrance 14k · F1 25\.6k · F2 39k · F3 64\.9k · F6 390k · F7 840k · M1 1\.05M · .* · M7 20M$/,
  );
  expect(healthOf('BLUE_JERRY_CREATURE')).toBeUndefined();
});

// Bacte's lore reads `Mob Types: None!`.
it('shows the Type of a mob the game says has none as None', () => {
  const type = pageAt80x18('BACTE_BOSS').find((line) =>
    line.startsWith('  Type '),
  );
  expect(type?.trimEnd()).toMatch(/^ {2}Type +None$/);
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
// (`COMBAT_MERCHANT_NPC`) gives both.
it("names an NPC's island before its lore, and its coordinates when the data has them", () => {
  const island = (id: string) =>
    pageAt80x18(id)
      .find((line) => line.includes('Island'))
      ?.trim();
  expect(island('SANGER_NPC')).toBe('Island  Torrhus Canyon');
  expect(island('COMBAT_MERCHANT_NPC')).toBe('Island  Hub · -50, 69, -67');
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
