// The pages of slayers, Catacombs and the dungeon classes, over the committed snapshot, whose
// levels and bosses the fixture lacks.
import {
  committedDataDirectory,
  loadItemCatalog,
} from '@r0cksolid/emerald-core/loader';
import { expect, it } from 'vitest';
import { MAX_XP } from './levels.ts';
import { plain } from './paint.test-helper.ts';
import { entryId, initialState, reduce } from './state.ts';
import type { Action, State } from './state.ts';
import type { Paint } from './theme.ts';
import { drawFrame, MIN_SIZE } from './view.ts';

const catalog = await loadItemCatalog(committedDataDirectory(), null);

const after = (actions: Action[], from: State = initialState(catalog)) =>
  actions.reduce<State>(
    (state, action) => reduce(catalog, state, action),
    from,
  );
const type = (text: string): Action => ({ type: 'type', text });
const open: Action = { type: 'open' };
const back: Action = { type: 'back' };
const right: Action = { type: 'side', by: 1 };
const left: Action = { type: 'side', by: -1 };
const move = (by: number): Action => ({ type: 'move', by });
const last: Action = { type: 'jump', to: 'last' };

const page = (query: string, ...actions: Action[]) =>
  after([type(query), open, ...actions]);
const drawn = (state: State, size = { width: 80, height: 25 }) =>
  drawFrame(catalog, state, size, plain);
/** The lines of a state's frame that hold text, without the spaces after it. */
const lines = (state: State) =>
  drawn(state)
    .lines.map((line) => line.trimEnd())
    .filter(Boolean);

/** The palette's rows for a query, and the core's search rows for it. */
const palette = (query: string) => ({
  rows: after([type(query)]).palette?.entries.map(entryId) ?? [],
  found: catalog
    .search(query, 40, 0)
    .rows.map((row) =>
      row.kind === 'item'
        ? row.item.id
        : (row.target ?? row.members[0]?.id ?? ''),
    ),
});

it('puts the page a query names exactly first, above the rows the search still finds', () => {
  for (const [query, id] of [
    ['wolf', 'wolf'],
    ['Wolf Slayer', 'wolf'],
    ['sven packmaster', 'wolf'],
    ['catacombs', 'catacombs'],
    ['mage', 'mage'],
  ] as const) {
    const { rows, found } = palette(query);
    expect(rows, query).toEqual([id, ...found]);
  }
  // A count is of something to make.
  expect(palette('wolf x2').rows[0]).toBe('WOLF_MONSTER');
});

it('puts the pages a query is part of a name of right below the top result', () => {
  const slayers = catalog.slayers.map(({ id }) => id);
  for (const [query, pages] of [
    ['cata', ['catacombs']],
    [' sven pack', ['wolf']],
    ['slayer', slayers],
    // The start of a later word, but neither the middle of one nor two letters.
    ['demon', ['blaze']],
    ['ombie', []],
    ['wo ', []],
  ] as const) {
    const { rows, found } = palette(query);
    const [top, ...rest] = found;
    expect(rows, query).toEqual([top, ...pages, ...rest]);
  }
  // With no other results, the page is the result.
  expect(palette('wolf slaye')).toEqual({ rows: ['wolf'], found: [] });
});

it("counts a slayer's bosses to the level ←/→ picks, from the total typed", () => {
  const typed = page('wolf', type('150k'));
  expect(lines(typed)).toContainEqual(
    expect.stringMatching(/You have {2}✎ 150k {2}XP +Level 0/),
  );
  const saved = after([open], typed);
  expect(lines(saved)).toEqual(
    expect.arrayContaining([
      '  You have  150,000 XP   Level 7',
      '  Reach     ‹ Level 8 ›  250,000 XP left',
      expect.stringMatching(/^ {3}Tier 5 +1,500 +167 +16,700,000$/),
    ]),
  );
  // Neither below the next level nor above the highest.
  expect(lines(after([left], saved))).toEqual(lines(saved));
  expect(lines(after([right, right, right], saved))).toContain(
    '  Reach     ‹ Level 9 ›  850,000 XP left',
  );
  // Reach is the next level again on another visit, and once the XP passes the one picked.
  for (const next of [
    after([right, back, type('wolf'), open], saved),
    page('wolf', right, type('150k'), open),
  ]) {
    expect(lines(next)).toContain('  Reach     ‹ Level 8 ›  250,000 XP left');
  }
});

it("opens the selected tier's boss, and Esc returns to its row", () => {
  for (const { id, name, tiers } of catalog.slayers) {
    const row = page(id, last);
    const boss = after([open], row);
    expect(boss.screen, name).toMatchObject({
      kind: 'mob',
      mob: {
        id: `${name.toUpperCase().replace(' ', '_')}_${tiers.length}_BOSS`,
      },
    });
    expect(after([back], boss).screen).toEqual(row.screen);
  }
});

it('says a slayer is at its highest level, and lists no bosses to open', () => {
  const highest = page('zombie', type('1m'), open);
  const text = lines(highest).join('\n');
  expect(text).toContain('Level 9 is the highest');
  expect(text).not.toMatch(/Bosses|open boss/);
  expect(after([open], highest).screen).toEqual(highest.screen);
});

it('rolls XP past what a Catacombs level needs over into the next ones', () => {
  const total = page('catacombs', type('12,345,678'), open);
  expect(lines(total)).toEqual(
    expect.arrayContaining([
      '   Level       ‹ 34 ›',
      '▌  XP into it  2,386,038 / 3,300,000',
      '   Reach       ‹ 35 ›   913,962 XP left',
    ]),
  );
  expect(total.xp).toEqual(new Map([['catacombs', 12_345_678]]));
  // XP typed next goes into that level, and a class keeps XP of its own.
  const into = after([type('100k'), open], total);
  expect(into.xp.get('catacombs')).toBe(9_959_640 + 100_000);
  expect(lines(after([back, type('mage'), open], into))).toContain(
    '▌  XP into it  0 / 50',
  );
});

it('changes the level of the row it is on, keeping the XP into it within the level', () => {
  const level = page('catacombs', type('12,345,678'), open, move(-1));
  const lower = after([left], level);
  expect(lines(lower)).toEqual(
    expect.arrayContaining([
      '▌  Level       ‹ 33 ›',
      '   XP into it  2,386,038 / 2,500,000',
    ]),
  );
  expect(lines(after([left], lower))).toContain(
    '   XP into it  1,899,999 / 1,900,000',
  );
  const reach = after([move(2), right, right], level);
  expect(lines(reach)).toEqual(
    expect.arrayContaining([
      '   Level       ‹ 34 ›',
      expect.stringMatching(/^▌ {2}Reach {7}‹ 37 › /),
    ]),
  );
});

it('types a level in the Level and Reach rows, and the nearest one for one out of range', () => {
  const start = page('catacombs', type('100'), open, move(-1));
  const typing = after([type('34')], start);
  expect(lines(typing)).toContain('▌  Level       ✎ 34');
  // The XP into the level typed over, 50 past level 1, stays.
  const level = after([open], typing);
  expect(lines(level)).toEqual(
    expect.arrayContaining([
      '▌  Level       ‹ 34 ›',
      '   XP into it  50 / 3,300,000',
    ]),
  );
  const reach = (text: string) =>
    lines(after([move(2), type(text), open], level)).find((line) =>
      line.includes('Reach'),
    );
  expect(reach('40')).toBe('▌  Reach       ‹ 40 ›   41,599,950 XP left');
  // Below the level, the next one; past the curve's end, the last.
  expect(reach('12')).toBe('▌  Reach       ‹ 35 ›   3,299,950 XP left');
  expect(reach('999999')).toMatch(/^▌ {2}Reach {7}‹ 5,0\d\d › /);
  expect(lines(after([type('999999'), open], level))).toContainEqual(
    expect.stringMatching(/^▌ {2}Level {7}‹ 5,0\d\d ›$/),
  );
  // An erased number, and a cancelled one, change nothing.
  const erased: Action = { type: 'erase', what: 'all' };
  expect(lines(after([type('9'), erased, open], level))).toEqual(lines(level));
  expect(lines(after([type('9'), back], level))).toEqual(lines(level));
});

/** The Catacombs page 2,458,900 XP short of level 30, with a floor's row selected. */
const onFloor = (row: number) =>
  page(
    'catacombs',
    type('625,740'),
    open,
    move(1),
    type('30'),
    open,
    move(1 + row),
  );

it('counts the runs of each floor to the level, from the XP typed for one', () => {
  const floorVII = onFloor(6);
  expect(lines(floorVII)).toEqual(
    expect.arrayContaining([
      '   Reach       ‹ 30 ›   2,458,900 XP left',
      // The wiki's base XP for a run, until the player types their own; 491.8 runs is 492.
      expect.stringMatching(/^ {3}Floor VI +~5,000 +~492$/),
      expect.stringMatching(/^▌ {2}Floor VII +~30,000 +~82$/),
      // The wiki states none for this one.
      expect.stringMatching(/^ {3}Master Mode IV +– +–$/),
    ]),
  );
  const typing = after([type('45k')], floorVII);
  expect(lines(typing)).toContainEqual(
    expect.stringMatching(/^▌ {2}Floor VII +✎ 45k +~82$/),
  );
  const saved = after([open], typing);
  expect(saved.xp).toEqual(
    new Map([
      ['catacombs', 625_740],
      ['F7', 45_000],
    ]),
  );
  // 54.6 runs, so 55, and the other floors stay as they were.
  expect(lines(saved)).toContainEqual(
    expect.stringMatching(/^▌ {2}Floor VII +45,000 +55$/),
  );
  expect(lines(saved).filter((line) => / ~\S+ +~\S+$/.test(line))).toHaveLength(
    9,
  );
  expect(lines(saved).filter((line) => / – +–$/.test(line))).toHaveLength(4);
  // The runs follow the goal, and a zero brings the wiki's number back.
  const nearer = after([move(-7), type('29'), open], saved);
  expect(lines(nearer)).toContainEqual(
    expect.stringMatching(/^ {3}Floor VII +45,000 +37$/),
  );
  expect(lines(after([type('0'), open], saved))).toContainEqual(
    expect.stringMatching(/^▌ {2}Floor VII +~30,000 +~82$/),
  );
  // Neither ←/→ nor Enter does anything on a floor.
  expect(after([right, open], saved)).toEqual(saved);
});

it('lists no floors on a class page', () => {
  expect(lines(page('mage')).join('\n')).not.toMatch(/Floor|Master Mode/);
  expect(after([last], page('mage')).screen).toMatchObject({ cursor: 2 });
});

it('draws every row of the Catacombs page as it is moved over in the smallest window', () => {
  /** The row drawn as selected, after the frame reports back as the terminal does. */
  const step = (state: State, action: Action) => {
    const frame = drawn(after([action], state), MIN_SIZE);
    expect(frame.dropped).toBe(0);
    expect(frame.lines).toHaveLength(MIN_SIZE.height);
    return {
      frame,
      state: after([action, { type: 'viewed', frame }], state),
      row: frame.lines[frame.selectedLine ?? -1],
    };
  };
  const names = [
    'Level',
    'XP into it',
    'Reach',
    ...['Floor', 'Master Mode'].flatMap((mode) =>
      ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'].map((n) => `${mode} ${n}`),
    ),
  ];
  let current = step(page('catacombs'), { type: 'jump', to: 'first' });
  const down = names.map((_, index) => {
    current = index === 0 ? current : step(current.state, move(1));
    return current.row;
  });
  const up = names.map((_, index) => {
    current = index === 0 ? current : step(current.state, move(-1));
    return current.row;
  });
  for (const rows of [down, up.toReversed()]) {
    names.forEach((name, index) =>
      expect(rows[index]).toMatch(new RegExp(`^▌ {2}${name} `)),
    );
  }
  // Paging down and back up leaves no floor undrawn.
  for (const by of [1, -1] as const) {
    const seen = new Set<string>();
    for (const [index] of names.entries()) {
      current =
        index === 0 ? current : step(current.state, { type: 'page', by });
      names
        .filter((name) =>
          current.frame.lines.some((line) =>
            line.slice(3).startsWith(`${name} `),
          ),
        )
        .forEach((name) => seen.add(name));
    }
    expect([...names].filter((name) => !seen.has(name))).toEqual([]);
  }
});

it('shortens the floor names when long numbers need their room', () => {
  const far = after([move(-14), type('50'), open, move(14)], onFloor(13));
  const frame = drawn(after([type('1'), open], far), MIN_SIZE);
  expect(frame.lines.join('\n')).toMatch(/▌ {2}M7 +1 +569,183,900 *$/m);
});

it('cuts no number in the smallest window, typed or saved', () => {
  /** Cuts as the terminal's paint does, with a mark. */
  const marked: Paint = {
    ...plain,
    truncate: (text, columns) =>
      plain.width(text) > columns
        ? `${plain.truncate(text, columns - 1)}…`
        : text,
    line: (text, columns, surface) =>
      plain.line(marked.truncate(text, columns), columns, surface),
  };
  const longest = '1000000000000.123456';
  /** The Catacombs page at level 49 with this XP typed into it. */
  const intoLevel = (typed: string) =>
    page('catacombs', move(-1), type('49'), open, move(1), type(typed));
  /** The Catacombs page with this goal and XP a run typed for Floor I, from no XP. */
  const floorI = (goal: string, typed: string) =>
    page('catacombs', move(1), type(goal), open, move(1), type(typed));
  /** What the selected row shows whole, and the page. */
  const pages: readonly (readonly [string, State])[] = [
    ['XP into it  ✎ 10,000,000', intoLevel('10000000')],
    ['✎ 1,000,000,000,000.123456', page('catacombs', type(longest))],
    [
      '✎ 9,007,199,254,740,991.123456',
      page('mage', move(-1), type('9007199254740991.123456')),
    ],
    ['✎ 1,000,000.000001   ~7122621', floorI('50', '1000000.000001')],
    ['✎ 1,000,000,000,000.123456', floorI('999999', longest)],
    [
      '1000000000000             1',
      after([open], floorI('548', '1000000000000')),
    ],
    // Floor II at 1 XP a run takes a run for every XP left, below Floor I's 13 digits.
    [
      '1   1000169809640',
      after(
        [open, move(1), type('1'), open],
        floorI('999999', '1000000000000'),
      ),
    ],
    ['You have  ✎ 1,000,000,000,000.123456', page('wolf', type(longest))],
    [
      'You have  1,000,000,000,000 XP',
      page('wolf', type('1000000000000'), open),
    ],
  ];
  for (const [shown, state] of pages) {
    const text = drawFrame(catalog, state, MIN_SIZE, marked).lines.join('\n');
    expect.soft(text).toContain(shown);
    expect.soft(text).not.toContain('…');
  }
});

it('keeps the total within what can be saved when another window changes the level first', () => {
  const typed = page('catacombs', type('1000000000000'));
  const changed = reduce(catalog, typed, {
    type: 'kept',
    opened: [],
    xp: new Map([['catacombs', 50]]),
    warning: undefined,
  });
  for (const commit of [open, move(1)]) {
    expect(after([commit], changed).xp.get('catacombs')).toBe(MAX_XP);
  }
});

it('draws every page whole in the smallest window, with its numbers uncut', () => {
  const states = [
    ...catalog.slayers.flatMap(({ id }) => [
      page(id, right, right, right, right, right, right, right, right, last),
      page(id, type('999999999999')),
    ]),
    page('catacombs', type('569809639'), open),
    page('mage', type('2386038')),
  ];
  for (const state of states) {
    const { lines: frame, dropped, selectedLine } = drawn(state, MIN_SIZE);
    expect(frame).toHaveLength(MIN_SIZE.height);
    expect(dropped).toBe(0);
    expect(selectedLine).toBeDefined();
    expect(frame.join('\n')).toMatch(/ left *$/m);
  }
  // The farthest goals from no XP.
  for (const [level, left] of [
    ['548', /‹ 548 › +100,169,809,640 left *$/m],
    ['999999', /‹ 5,0\d\d › +1,\d{3},\d{3},\d{3},\d{3} *$/m],
  ] as const) {
    const far = page('catacombs', move(1), type(level), open);
    expect(drawn(far, MIN_SIZE).lines.join('\n')).toMatch(left);
  }
  // The widest costs, which take the place of a word in the titles.
  const rift = drawn(page('vampire', right, right, right, right), MIN_SIZE);
  expect(rift.lines.join('\n')).toMatch(/Tier 1 +10 +240 +480,000 × Mote/);
});
