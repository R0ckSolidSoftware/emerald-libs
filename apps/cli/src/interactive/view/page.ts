// A page: its title, facts and the tables of its sections, which scroll as one list under one
// cursor.
import { dropOddsKind } from '@r0cksolid/emerald-core';
import type {
  DeepReadonly,
  DropSource,
  MobHealth,
  NpcRecipe,
  Recipe,
} from '@r0cksolid/emerald-core';
import {
  greenhouseKey,
  ruleSentence,
  surfaceText,
} from '../../format-greenhouse.ts';
import { huntParts, nounFor, number, waySections } from '../../format-ways.ts';
import { noteText, rowItems, sectionsOf } from '../pages.ts';
import type { Page, Section } from '../pages.ts';
import type { PageScreen, PageSize } from '../state.ts';
import { colours } from '../theme.ts';
import { coins, region, windowTop } from './kit.ts';
import type { Kit } from './kit.ts';

/**
 * A mob's health in one line: `13,000` or `5 hits`, and for a dungeon mob each floor's,
 * by the names players give the floors: `Entrance 14k · F1 25.6k · M1 1.05M`.
 */
function healthText(tiers: DeepReadonly<MobHealth[]>): string {
  return tiers
    .map(({ min, max, hits, floor, masterMode }) => {
      // Up to fifteen floors share the line, so theirs are shortened as coins are.
      const amount = floor === undefined ? number : coins;
      const span = min === max ? amount(min) : `${amount(min)}–${amount(max)}`;
      const health = hits ? `${span} ${nounFor(max, 'hit')}` : span;
      if (floor === undefined) {
        return health;
      }
      return `${floor === 0 ? 'Entrance' : `${masterMode ? 'M' : 'F'}${floor}`} ${health}`;
    })
    .join(' · ');
}

/**
 * One row of a page's table: its cells, and a fuller line for the strip after the name of
 * the item the row opens.
 */
type Row = {
  readonly cells: readonly string[];
  readonly detail: string;
};
type Table = {
  readonly heading: string;
  readonly columns: readonly string[];
  readonly rows: readonly Row[];
  readonly empty: string;
};
type PageLayout = {
  readonly title: string;
  readonly id: string;
  readonly tabs:
    | { readonly labels: readonly string[]; readonly index: number }
    | undefined;
  /** Each fact's label and text; a `prose` fact gives way first when the facts don't fit. */
  readonly facts: readonly (readonly [
    label: string,
    text: string,
    kind?: 'prose',
  ])[];
  /**
   * Whether the facts are a fixed head, such as a Greenhouse layout, which the table
   * below gives way to, rather than prose cut to make room for the table.
   */
  readonly fixed?: true;
};

/** How a recipe uses an item, for the Used in table: bought from its seller, or the recipe's kind. */
function howUsed(recipe: DeepReadonly<Recipe>): string {
  return recipe.kind === 'npc'
    ? `buy · ${recipe.seller.displayName}`
    : recipe.kind;
}

/** The page screens, drawn with a kit. */
export function pageView(kit: Kit) {
  const { catalog, paint, t, pad, fill, spread, rule, band, hints } = kit;
  const { rarityOf, nameOf, named, bolded, kindOf, header } = kit;

  /**
   * A drop's odds: `35%`, `1/2,000` below 1%, the source's text when it could not be read,
   * `?` when the source gives none, or `odds unknown` when {@link dropOddsKind} says the
   * percentage isn't the odds.
   */
  function odds(drop: DeepReadonly<DropSource>): string {
    const { chance } = drop;
    if (chance.kind === 'raw') {
      return t.subtle(chance.text);
    }
    if (chance.kind === 'unknown') {
      return t.subtle('?');
    }
    if (dropOddsKind(drop) === 'unknown') {
      return t.subtle('odds unknown');
    }
    return chance.percent < 1
      ? t.text(`1/${number(Math.round(100 / chance.percent))}`)
      : t.text(`${Number(chance.percent.toPrecision(3))}%`);
  }

  /**
   * What an offer costs: `1.5M coins`, `8 × Enchanted Ender Pearl` … An incomplete
   * offer's costs are partial, so they carry a warning and are never `free`.
   */
  function cost(offer: DeepReadonly<NpcRecipe>): string {
    const known = offer.costs
      .map((each) =>
        each.kind === 'coins'
          ? t.coins(`${coins(each.amount)} ${nounFor(each.amount, 'coin')}`)
          : `${t.text(`${number(each.count)} ×`)} ${named(each.id)}`,
      )
      .join(t.subtle(', '));
    if (offer.completeness.status === 'incomplete') {
      return [known, t.warning('incomplete')]
        .filter(Boolean)
        .join(t.subtle(', '));
    }
    return known || t.subtle('free');
  }

  /** A section as a table: its heading, columns and rows. */
  function tableOf(section: Section, id: string): Table {
    switch (section.kind) {
      case 'drops':
        return {
          heading: 'Drops',
          columns: ['Drop', 'Odds', 'Count', 'Notes'],
          rows: section.rows.map((drop) => {
            const notes = [
              ...(drop.qualifier ? [drop.qualifier] : []),
              ...drop.notes.map(noteText),
            ].join(' · ');
            const count =
              drop.minCount === drop.maxCount
                ? `×${number(drop.maxCount)}`
                : `×${number(drop.minCount)}–${number(drop.maxCount)}`;
            return {
              cells: [
                named(drop.item),
                odds(drop),
                t.text(count),
                t.muted(notes),
              ],
              detail: `${odds(drop)} ${t.text(count)}${notes ? `  ${t.muted(notes)}` : ''}`,
            };
          }),
          empty: 'No drops in the data.',
        };
      case 'hunts':
        return {
          heading: 'Hunt',
          columns: ['Method', 'Shard', 'Notes'],
          rows: section.rows.map(({ item, hunt }) => {
            const { method, note } = huntParts(hunt);
            return {
              cells: [t.text(method), named(item), t.muted(note)],
              detail: `${t.subtle('by')} ${t.text(method)}${note ? `  ${t.muted(note)}` : ''}`,
            };
          }),
          empty: '',
        };
      case 'plants':
        return {
          heading: 'Plants',
          columns: ['Key', 'Plant', 'Surface', 'Kind'],
          rows: section.rows.map(({ item, placed, symbols, legendIndex }) => {
            const surface = t.text(surfaceText(placed.surface));
            const kind = placed.mutation ? 'mutation' : 'base crop';
            return {
              cells: [
                t.plant(symbols.join(' '), legendIndex),
                named(item),
                surface,
                t.muted(kind),
              ],
              detail: `${surface} ${t.subtle(`· ${kind}`)}`,
            };
          }),
          empty: '',
        };
      case 'offers': {
        const unlocks = section.rows.some(({ offer }) => offer.unlockText);
        return {
          heading: 'Sells',
          columns: ['Item', 'Cost', ...(unlocks ? ['Unlock'] : [])],
          rows: section.rows.map(({ item, offer }) => ({
            cells: [
              `${t.text(`${number(offer.outputCount)} ×`)} ${named(item)}`,
              cost(offer),
              ...(unlocks
                ? [offer.unlockText ? t.requirement(offer.unlockText) : '']
                : []),
            ],
            detail: `${t.subtle('for')} ${cost(offer)}${offer.unlockText ? `  ${t.requirement(`⚑ ${offer.unlockText}`)}` : ''}`,
          })),
          empty: 'Sells nothing in the data.',
        };
      }
      case 'uses': {
        const takes = (recipe: DeepReadonly<Recipe>) =>
          recipe.costs.reduce(
            (sum, each) =>
              sum + (each.kind === 'item' && each.id === id ? each.count : 0),
            0,
          );
        return {
          heading: 'Used in',
          columns: ['Item', 'How', 'Takes'],
          rows: section.rows.map(({ item, recipe }) => ({
            cells: [
              named(item),
              t.muted(howUsed(recipe)),
              t.text(`${number(takes(recipe))}×`),
            ],
            detail: `${t.subtle('takes')} ${t.text(number(takes(recipe)))} ${named(id)} ${t.subtle(`· ${howUsed(recipe)}`)}`,
          })),
          empty: 'Not used in any recipe either.',
        };
      }
    }
  }

  /** A page's title, tabs and facts. */
  function layoutOf(screen: Page): PageLayout {
    switch (screen.kind) {
      case 'mob': {
        const { mob } = screen;
        const variant = mob.variants[screen.variant];
        const summary = catalog.summaryOf(mob.id);
        // Absent when the lore does not say, and empty when the game says it has none.
        const types = summary?.mobTypes;
        const level = variant?.level === undefined ? '' : `Lv ${variant.level}`;
        // The island leads Where rather than sitting in the title, so it wraps rather than
        // being cut on a narrow window, and is the last of Where to give way.
        const where = [variant?.island, mob.about].filter(Boolean).join(' · ');
        return {
          title: `${t.danger('✕')} ${t.rarity(nameOf(mob.id), summary?.rarity ?? 'UNKNOWN', true)}  ${t.muted([summary?.mobKind ?? 'mob', level].filter(Boolean).join(' · '))}`,
          id: mob.id,
          tabs:
            mob.variants.length > 1
              ? {
                  labels: mob.variants.map((each) => each.label),
                  index: screen.variant,
                }
              : undefined,
          facts: [
            [
              'Where',
              where ? t.text(where) : t.subtle('no description in the data'),
              'prose',
            ],
            ...(types
              ? [
                  [
                    'Type',
                    t.muted(types.join(', ') || 'None'),
                    'prose',
                  ] as const,
                ]
              : []),
            ...(variant && variant.health.length > 0
              ? [
                  [
                    'Health',
                    `${t.danger('♡')} ${t.text(healthText(variant.health))}`,
                  ] as const,
                ]
              : []),
            ...(variant && variant.needs.length > 0
              ? [['Needs', t.requirement(variant.needs.join(' · '))] as const]
              : []),
          ],
        };
      }
      case 'npc': {
        const { npc } = screen;
        const { place } = npc;
        const at = place?.coordinates;
        return {
          title: `${t.accent('☻')} ${t.rarity(nameOf(npc.id).replace(/\s*\((?:Rift )?NPC\)$/, ''), rarityOf(npc.id), true)}  ${t.muted('NPC')}`,
          id: npc.id,
          tabs: undefined,
          facts: [
            ...(place
              ? [
                  [
                    'Island',
                    t.text(
                      at
                        ? `${place.island} · ${at.x}, ${at.y}, ${at.z}`
                        : place.island,
                    ),
                  ] as const,
                ]
              : []),
            ...(npc.about
              ? [['About', t.text(npc.about), 'prose'] as const]
              : []),
          ],
        };
      }
      case 'noWay': {
        const { page } = screen;
        return {
          title: `${t.coins('★')} ${bolded(page.id)}  ${t.muted(kindOf(page.id))}`,
          id: page.id,
          tabs: undefined,
          facts: [
            [
              'Ways',
              t.warning('No known way to get this item in the data yet.'),
            ],
            ...waySections(
              page.ways,
              { dim: t.muted, tag: t.tag },
              kit,
            ).flatMap(({ lines }) =>
              lines.map(({ text }) => ['', text] as const),
            ),
          ],
        };
      }
      case 'greenhouse': {
        const { id, answer } = screen.greenhouse;
        const title = `${t.accent('✿')} ${bolded(id)}  ${t.muted('Greenhouse mutation')}`;
        if (answer.kind === 'special') {
          return {
            title,
            id,
            tabs: undefined,
            facts: [['Spawns', t.text(ruleSentence(nameOf(id), answer.rule))]],
          };
        }
        const { grid, kinds } = greenhouseKey(answer);
        const kindOfSymbol = new Map(
          kinds.flatMap(({ symbols }, index) =>
            symbols.map((symbol) => [symbol, index] as const),
          ),
        );
        const drawn = (symbol: string) => {
          const index = kindOfSymbol.get(symbol);
          if (index !== undefined) {
            return t.plant(symbol, index);
          }
          return symbol === '*' ? t.title(symbol) : t.subtle(symbol);
        };
        const fire = kinds.findIndex(
          ({ placed }) => placed.plant.kind === 'fire',
        );
        const fireKind = kinds[fire];
        return {
          title,
          id,
          tabs: undefined,
          fixed: true,
          facts: [
            ...grid.map(
              (row, index) =>
                [
                  index === 0 ? 'Layout' : '',
                  row.map(drawn).join(' '),
                ] as const,
            ),
            [
              'Target',
              `${t.title('*')} ${t.text(surfaceText(answer.target.surface))}`,
            ],
            ...(fireKind
              ? [
                  [
                    'Fire',
                    `${t.plant(fireKind.symbols.join(' '), fire)} ${t.text(surfaceText(fireKind.placed.surface))}`,
                  ] as const,
                ]
              : []),
          ],
        };
      }
    }
  }

  /** A table's lines: its rule, column titles and rows, columns sized to their content. */
  function tableLines(
    table: Table,
    width: number,
    first: number,
    cursor: number,
  ): string[] {
    const available = width - 3 - 2 * (table.columns.length - 1);
    const last = table.columns.length - 1;
    const widths = table.columns.map((title, column) =>
      column === last
        ? 0
        : Math.min(
            Math.max(
              title.length,
              ...table.rows.map((row) => paint.width(row.cells[column] ?? '')),
            ),
            Math.floor(available * (column === 0 ? 0.42 : 0.24)),
          ),
    );
    widths[last] = Math.max(
      1,
      available - widths.reduce((sum, each) => sum + each, 0),
    );
    const line = (cells: readonly string[]) =>
      cells.map((cell, column) => pad(cell, widths[column] ?? 1)).join('  ');
    return [
      rule(
        t.border('──') +
          t.heading(` ${table.heading} `) +
          t.subtle(`${table.rows.length} `),
        width,
      ),
      `   ${line(table.columns.map((title) => t.subtle(title)))}`,
      ...(table.rows.length === 0 ? [`   ${t.muted(table.empty)}`] : []),
      ...table.rows.map((row, index) => {
        const selected = first + index === cursor;
        return fill(
          `${selected ? t.accent('▌') : ' '}  ${line(row.cells)}`,
          width,
          selected ? colours.selection : colours.canvas,
        );
      }),
    ];
  }

  /**
   * A page, its tables scrolled from the screen's scroll to keep the cursor's row in view;
   * `selectedLine` is that row's index in `lines`, when it is drawn, `pageSize` counts
   * table rows, not their rules, titles or blank lines (see {@link PageSize}), and `dropped`
   * counts the lines of a fixed head, such as a Greenhouse layout, that did not fit.
   */
  function page(
    screen: PageScreen,
    width: number,
    rows: number,
  ): {
    lines: string[];
    scroll: number;
    selectedLine: number | undefined;
    pageSize: PageSize | undefined;
    dropped: number;
  } {
    const layout = layoutOf(screen);
    const sections = sectionsOf(screen);
    const tables = sections.map((section) => tableOf(section, layout.id));
    // A title already holds the id of an item that shares its name.
    const aside = layout.title.includes(layout.id)
      ? ''
      : `${t.subtle(layout.id)} `;
    const head = [
      header(),
      '',
      // What a player reads about the item outranks its internal id.
      spread(`  ${layout.title}`, aside, width, 'right'),
    ];
    if (layout.tabs) {
      const { labels, index } = layout.tabs;
      const tabs = labels.map((label, at) =>
        at === index
          ? band(` ${t.accent(label)} `, colours.selection, colours.canvas)
          : t.muted(` ${label} `),
      );
      head.push(
        `  ${t.subtle('‹')}${tabs.join(t.subtle('·'))}${t.subtle('›')}`,
      );
    }
    const labelWidth = Math.max(
      0,
      ...layout.facts.map(([label]) => label.length),
    );
    const textWidth = Math.max(10, width - labelWidth - 6);
    const wrapped = layout.facts.map(([label, text, kind]) => ({
      label,
      kind,
      parts: paint.wrap(text, textWidth),
    }));
    const factLines = (label: string, parts: readonly string[]) =>
      parts.map(
        (part, index) =>
          `  ${t.muted((index === 0 ? label : '').padEnd(labelWidth))}  ${part}`,
      );
    const facts = wrapped.flatMap(({ label, parts }) =>
      factLines(label, parts),
    );
    // The tables scroll as one list; a table's rows start below its rule and column titles.
    const body: string[] = [];
    // The body line of each table row, in cursor order.
    const rowLines: number[] = [];
    let first = 0;
    for (const [index, table] of tables.entries()) {
      if (index > 0) {
        body.push('');
      }
      rowLines.push(...table.rows.map((_, at) => body.length + 2 + at));
      body.push(...tableLines(table, width, first, screen.cursor));
      first += table.rows.length;
    }
    const cursorLine = rowLines[screen.cursor] ?? 0;

    const row = tables.flatMap((table) => table.rows)[screen.cursor];
    // The item Enter opens, read as the reducer reads it.
    const item = rowItems(sections)[screen.cursor];
    const foot = [
      t.border('─'.repeat(width)),
      row && item !== undefined ? `  ${named(item)} ${row.detail}` : '',
      hints(
        [
          ['↑↓', 'move'],
          ...(layout.tabs ? [['←→', 'variant'] as const] : []),
          ...(row ? [['⏎', 'open'] as const] : []),
          ['esc', 'back'],
          ['^K', 'search'],
          ['q', 'quit'],
        ],
        width,
      ),
    ];
    const screenRegion = region(rows, head, foot);
    const { bodyRows } = screenRegion;
    // The facts in at most `room` lines. A prose fact gives way first, down to its first
    // line, its last kept line ending in an ellipsis; only then are the facts cut from the
    // bottom, ending in an ellipsis line.
    const cut = (room: number) => {
      let excess = facts.length - room;
      const shortened =
        excess <= 0
          ? facts
          : wrapped.flatMap(({ label, kind, parts }) => {
              const keep =
                kind === 'prose'
                  ? Math.max(1, parts.length - excess)
                  : parts.length;
              if (keep === parts.length) {
                return factLines(label, parts);
              }
              excess -= parts.length - keep;
              const [last = ''] = paint.wrap(
                parts[keep - 1] ?? '',
                textWidth - 1,
              );
              return factLines(label, [
                ...parts.slice(0, keep - 1),
                `${last}${t.subtle('…')}`,
              ]);
            });
      return shortened.length <= room
        ? { kept: shortened, lost: 0 }
        : {
            kept: [
              ...shortened.slice(0, room - 1),
              `  ${' '.repeat(labelWidth)}  ${t.subtle('…')}`,
            ],
            lost: shortened.length - (room - 1),
          };
    };
    // Facts cannot scroll and tables can. Facts that are not a fixed head keep all but the
    // blank line under them and the 3 lines a table needs to show its rule, titles and
    // selected row: their prose gives way first, then that blank line, and only then are they
    // cut from the bottom. A fixed head keeps all but the selected row's line: the table gives
    // up its blank line, rule and titles first, and only then is the head cut, and the frame
    // told what it lost.
    const room = layout.fixed
      ? Math.max(1, bodyRows - 1)
      : Math.max(2, bodyRows - 1 - Math.min(3, body.length));
    const spaced = cut(room);
    const isTight = !layout.fixed && spaced.lost > 0;
    const { kept, lost } = isTight ? cut(room + 1) : spaced;
    // The blank line goes once it leaves no room for the table's rule, titles and a row;
    // the window then drops the rule, then the titles, as it narrows the lines above.
    const shownFacts =
      isTight || (layout.fixed && bodyRows - kept.length < 4)
        ? kept
        : [...kept, ''];
    const tableRegion = region(bodyRows, shownFacts, []);
    const view = Math.max(1, tableRegion.bodyRows);
    // Up to two lines above the cursor stay in view, so a table's first row shows its
    // rule and titles when the window has room for them.
    const above = Math.min(2, view - 1);
    const top = windowTop(
      screen.scroll,
      cursorLine,
      view,
      body.length,
      above,
      0,
    );
    const inView = (line: number) => line >= top && line < top + view;
    const selectedLine =
      row && inView(cursorLine)
        ? head.length + shownFacts.length + cursorLine - top
        : undefined;
    // A page moves by the rows in view, but no further than the window it lands in can
    // reach back: down, to the last row a window starting at the next row below shows;
    // up, to the first row whose window, with its `above` lines over the cursor, still
    // shows the next row above. Table chrome between them would otherwise leave a row
    // drawn in neither window.
    const shown = rowLines.flatMap((line, at) => (inView(line) ? [at] : []));
    const lineBelow = rowLines[(shown.at(-1) ?? screen.cursor) + 1];
    const lineAbove = rowLines[(shown[0] ?? screen.cursor) - 1];
    const down =
      lineBelow === undefined
        ? shown.length
        : rowLines.findLastIndex((line) => line < lineBelow + view) -
          screen.cursor;
    const up =
      lineAbove === undefined
        ? shown.length
        : screen.cursor -
          rowLines.findIndex((line) => line - above + view > lineAbove);
    return {
      lines: screenRegion.join(tableRegion.join(body.slice(top, top + view))),
      scroll: top,
      selectedLine,
      // A page with no table, such as a special rule's, has no list to page.
      pageSize:
        tables.length > 0
          ? {
              up: Math.min(shown.length, up),
              down: Math.min(shown.length, down),
            }
          : undefined,
      dropped: layout.fixed ? lost : 0,
    };
  }

  return { page };
}
