// The page of a slayer, or of Catacombs or a dungeon class: the player's XP, the level to
// reach and what is left to it.
import { slayerLevel } from '@r0cksolid/emerald-core';
import type { SlayerGoal } from '@r0cksolid/emerald-core';
import { costText } from '../../format-slayer.ts';
import { number } from '../../format-ways.ts';
import { slayerTitle } from '../../level-names.ts';
import {
  CURVE_ROWS,
  curveGoalOn,
  floorRuns,
  levelRows,
  slayerGoalOn,
  xpOn,
} from '../levels.ts';
import type { LevelPage, LevelScreen } from '../levels.ts';
import { fieldText } from '../number-field.ts';
import type { NumberField } from '../number-field.ts';
import type { SavedXp } from '../opened.ts';
import type { PageSize } from '../state.ts';
import { colours } from '../theme.ts';
import type { Surface } from '../theme.ts';
import { FIELD_HINTS, region, windowTop } from './kit.ts';
import type { Kit } from './kit.ts';

/** A curve page's row labels, by row. */
const LABELS: Readonly<Record<(typeof CURVE_ROWS)[number], string>> = {
  level: 'Level',
  xp: 'XP into it',
  reach: 'Reach',
};

/** The level pages, drawn with a kit. */
export function levelsView(kit: Kit) {
  const { catalog, paint, t, pad, fill, rule, input, hints, header } = kit;

  /** What a page is of, and what tells it apart: a slayer's boss, or that it is a class. */
  function heading(page: LevelPage): string {
    const [name, aside] =
      page.kind === 'slayer'
        ? [slayerTitle(page.slayer), page.slayer.name]
        : [page.name, page.id === 'catacombs' ? '' : 'Dungeon class'];
    return `${t.title(name)}${aside && `  ${t.muted(aside)}`}`;
  }

  /** A number being typed, on a line of `under`. */
  const typed = (field: NumberField, under: Surface) =>
    `${t.accent('✎')} ${input(fieldText(field), under)}`;

  /** A number of the floors' table: dimmed and marked when it is of a base XP, a dash without one. */
  function amount(
    value: number | undefined,
    isBase: boolean,
    style: (text: string) => string,
    format: (value: number) => string,
  ): string {
    if (value === undefined) {
      return t.subtle('–');
    }
    return isBase ? t.subtle(`~${format(value)}`) : style(format(value));
  }

  /** A value ←/→ changes. */
  const picked = (value: string) =>
    `${t.accent('‹')} ${t.title(value)} ${t.accent('›')}`;

  /** The first of `lines`, which say ever less, that fits in `width`, or the last. */
  const fitting = (lines: readonly string[], width: number) =>
    lines.reduce((chosen, line) =>
      paint.width(chosen) <= width ? chosen : line,
    );

  /**
   * The first of `starts` that leaves room in `width` for how much XP is left after it, with
   * its unit, or the last without one.
   */
  function withLeft(
    starts: readonly string[],
    xp: number,
    width: number,
  ): string {
    const amounts = starts.map((start) => start + t.text(number(xp)));
    const lines = amounts.flatMap((line) =>
      [' XP left', ' left'].map((unit) => line + t.muted(unit)),
    );
    return fitting([...lines, ...amounts.slice(-1)], width);
  }

  /** A table's column titles, and its rows' cells. */
  type Table = {
    readonly titles: readonly string[];
    readonly rows: readonly (readonly string[])[];
  };

  /**
   * A table's lines: the column titles, then a row each, the numbers right-aligned. Of
   * `tables`, which say the same in ever less room, the first that fits is drawn, or the last.
   */
  function tableLines(
    tables: readonly Table[],
    selected: number | undefined,
    width: number,
  ): string[] {
    const sized = ({ titles, rows }: Table) => {
      const lines = [titles.map((title) => t.subtle(title)), ...rows];
      const widths = titles.map((_, column) =>
        Math.max(...lines.map((line) => paint.width(line[column] ?? ''))),
      );
      const content = widths.reduce((sum, each) => sum + each, 3);
      return { lines, widths, spare: (width - content) / (titles.length - 1) };
    };
    const { lines, widths, spare } = tables
      .map(sized)
      .reduce((chosen, each) => (chosen.spare >= 2 ? chosen : each));
    const gap = ' '.repeat(Math.max(2, Math.min(4, Math.floor(spare))));
    return lines.map((cells, index) => {
      const line = cells
        .map((cell, column) => {
          const room = widths[column] ?? 0;
          return column === 0
            ? pad(cell, room)
            : ' '.repeat(room - paint.width(cell)) + cell;
        })
        .join(gap);
      const isSelected = selected !== undefined && index - 1 === selected;
      return fill(
        `${isSelected ? t.accent('▌') : ' '}  ${line}`,
        width,
        isSelected ? colours.selection : colours.canvas,
      );
    });
  }

  /** A slayer's tiers as table lines. */
  function tierLines({ tiers }: SlayerGoal, cursor: number, width: number) {
    const rows = tiers.map(({ tier, xp, bosses, cost }) => [
      t.text(`Tier ${tier}`),
      t.muted(number(xp)),
      t.title(number(bosses)),
      cost.kind === 'coins'
        ? t.coins(number(cost.amount))
        : t.text(costText(cost, kit.named)),
    ]);
    return tableLines(
      [
        { titles: ['Tier', 'XP each', 'Bosses', 'Cost'], rows },
        { titles: ['Tier', 'XP', 'Bosses', 'Cost'], rows },
      ],
      cursor,
      width,
    );
  }

  /** A page's floors as table lines, none on a page without floors. */
  function floorLines(
    { page, cursor, field }: LevelScreen,
    saved: SavedXp,
    xpLeft: number,
    width: number,
  ): string[] {
    const floors = floorRuns(catalog, page, saved, xpLeft);
    if (floors.length === 0) {
      return [];
    }
    const selected = cursor - CURVE_ROWS.length;
    const table = (
      label: 'name' | 'id',
      format: (value: number) => string,
    ): Table => ({
      titles: ['Floor', 'XP a run', 'Runs'],
      rows: floors.map(({ floor, xp, runs, isBase }, index) => [
        t.text(floor[label]),
        field && index === selected
          ? typed(field, colours.selection)
          : amount(xp, isBase, t.muted, format),
        amount(runs, isBase, t.title, format),
      ]),
    });
    const bare = table('id', String);
    const withoutRuns = {
      titles: bare.titles.slice(0, -1),
      rows: bare.rows.map((cells) => cells.slice(0, -1)),
    };
    return tableLines(
      [
        table('name', number),
        table('id', number),
        bare,
        // Only a long number being typed needs this: it is read whole before its runs are.
        ...(field ? [withoutRuns] : []),
      ],
      selected < 0 ? undefined : selected,
      width,
    );
  }

  /** A page's body, the line of its selected row, and its own keys. */
  type Body = {
    readonly lines: readonly string[];
    /** Rows below those lines, which scroll when the window can't hold them all. */
    readonly list?: readonly string[];
    /** Counted over the lines, then the list. */
    readonly selected: number | undefined;
    readonly keys: readonly (readonly [string, string])[];
  };

  function slayerBody(
    screen: LevelScreen,
    slayer: Extract<LevelPage, { readonly kind: 'slayer' }>['slayer'],
    xp: number,
    width: number,
  ): Body {
    const goal = slayerGoalOn(catalog, slayer, screen.reach, xp);
    const { field } = screen;
    const total = field ? typed(field, colours.canvas) : t.text(number(xp));
    const have = `${total}${t.text(' XP')}`;
    const line = (label: string, text: string) =>
      `  ${t.muted(label.padEnd(8))}  ${text}`;
    /** The player's XP and level, the XP over `room` columns. A long number may stand alone. */
    const haveLine = (level: number, room: number) =>
      fitting(
        [
          line('You have', `${pad(have, room)}  ${t.text(`Level ${level}`)}`),
          line('You have', have),
          line('You have', total),
        ],
        width,
      );
    if (goal.tiers.length === 0) {
      return {
        lines: [
          haveLine(goal.level, paint.width(have)),
          line('Reach', t.success(`Level ${goal.level} is the highest`)),
        ],
        selected: undefined,
        keys: [['0–9', 'your XP']],
      };
    }
    const reach = picked(`Level ${goal.level}`);
    const room = Math.max(paint.width(have), paint.width(reach));
    const head = [
      haveLine(slayerLevel(slayer, xp), room),
      withLeft(
        // Level with the line above, unless a long number being typed there leaves no room.
        [pad(reach, room), reach].map((each) => line('Reach', `${each}  `)),
        goal.xpNeeded,
        width,
      ),
      '',
      rule(t.border('──') + t.heading(' Bosses '), width),
    ];
    return {
      lines: [...head, ...tierLines(goal, screen.cursor, width)],
      // Below the column titles.
      selected: head.length + 1 + screen.cursor,
      keys: [
        ['0–9', 'your XP'],
        ['←→', 'level'],
        ['↑↓', 'tier'],
        ['⏎', 'open boss'],
      ],
    };
  }

  function curveBody(screen: LevelScreen, saved: SavedXp, width: number): Body {
    const xp = xpOn(saved, screen.page);
    const { start, level, xpNeeded } = curveGoalOn(catalog, screen.reach, xp);
    const on = CURVE_ROWS[screen.cursor];
    const goal = CURVE_ROWS.map((row) => {
      const selected = row === on;
      const surface = selected ? colours.selection : colours.canvas;
      const field = selected ? screen.field : undefined;
      const mark = selected ? t.accent('▌') : ' ';
      const label = `${mark}  ${t.muted(LABELS[row].padEnd(10))}  `;
      const needed = t.muted(` / ${number(start.xpForNextLevel)}`);
      if (field) {
        // What is typed stays whole, before its label or what the level takes. What is left
        // isn't shown, since it is to the level saved.
        const typing = typed(field, surface);
        const line = label + typing;
        const lines = [line, `${mark}  ${typing}`];
        return fill(
          fitting(row === 'xp' ? [line + needed, ...lines] : lines, width),
          width,
          surface,
        );
      }
      const texts = {
        level: () => label + picked(number(start.level)),
        xp: () => {
          const into = label + t.text(number(start.xpIntoLevel));
          return fitting([into + needed, into], width);
        },
        reach: () =>
          withLeft(
            // Level with the rows above, unless a far goal leaves no room.
            [
              `${label}${picked(number(level))}   `,
              `${mark}  ${t.muted(LABELS.reach)}  ${picked(number(level))} `,
            ],
            xpNeeded,
            width,
          ),
      };
      return fill(texts[row](), width, surface);
    });
    const [titles, ...list] = floorLines(screen, saved, xpNeeded, width);
    const lines = titles
      ? [
          ...goal,
          '',
          rule(t.border('──') + t.heading(' Floors '), width),
          titles,
        ]
      : goal;
    const keys = {
      level: ['←→ 0–9', 'level'],
      xp: ['0–9', 'XP'],
      reach: ['←→ 0–9', 'level'],
    } as const;
    return {
      lines,
      list,
      selected: on ? screen.cursor : screen.cursor - goal.length + lines.length,
      keys: [['↑↓', 'row'], on ? keys[on] : ['0–9', 'XP a run']],
    };
  }

  /**
   * A level page for the XP the player entered, in `rows` lines. The smallest window holds all
   * of a slayer's or class's page. On Catacombs' the floors scroll below the goal, from the
   * screen's `scroll`, and `scroll` answers where they ended up.
   */
  function levels(
    screen: LevelScreen,
    saved: SavedXp,
    width: number,
    rows: number,
  ): {
    lines: string[];
    scroll: number;
    selectedLine: number | undefined;
    pageSize: PageSize | undefined;
  } {
    const { page, field } = screen;
    const {
      lines,
      list = [],
      selected,
      keys,
    } = page.kind === 'slayer'
      ? slayerBody(screen, page.slayer, xpOn(saved, page), width)
      : curveBody(screen, saved, width);
    const head = [
      header(),
      '',
      pad(`  ${t.coins('✦')} ${heading(page)}`, width),
    ];
    const foot = [
      t.border('─'.repeat(width)),
      hints(
        field
          ? FIELD_HINTS
          : [...keys, ['esc', 'back'], ['^K', 'search'], ['q', 'quit']],
        width,
      ),
    ];
    const frame = region(rows, head, foot);
    const body = region(frame.bodyRows, lines, []);
    const view = body.bodyRows;
    // The selected floor keeps a floor above and below it in view; a row above the floors
    // brings back the first of them.
    const at = (selected ?? 0) - lines.length;
    const top = windowTop(screen.scroll, at, view, list.length, 1, 1);
    // A page moves by the floors in view but one, since the window it lands in shows one floor
    // before the selected one and must reach back to the next one.
    const step = list.length > view ? view - 1 : levelRows(screen);
    return {
      lines: frame.join(body.join(list.slice(top, top + view))),
      scroll: top,
      selectedLine:
        selected === undefined
          ? undefined
          : head.length + selected - (at < 0 ? 0 : top),
      pageSize: selected === undefined ? undefined : { up: step, down: step },
    };
  }

  return { levels, heading };
}
