// The page of a slayer, or of Catacombs or a dungeon class: the player's XP, the level to
// reach and what is left to it.
import { slayerLevel } from '@r0cksolid/emerald-core';
import type { SlayerGoal } from '@r0cksolid/emerald-core';
import { costText } from '../../format-slayer.ts';
import { number } from '../../format-ways.ts';
import { slayerTitle } from '../../level-names.ts';
import { CURVE_ROWS, curveGoalOn, levelRows, slayerGoalOn } from '../levels.ts';
import type { LevelPage, LevelScreen } from '../levels.ts';
import { fieldText } from '../number-field.ts';
import type { NumberField } from '../number-field.ts';
import type { PageSize } from '../state.ts';
import { colours } from '../theme.ts';
import type { Surface } from '../theme.ts';
import { FIELD_HINTS, region } from './kit.ts';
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

  /** A value ←/→ changes. */
  const picked = (value: string) =>
    `${t.accent('‹')} ${t.title(value)} ${t.accent('›')}`;

  /**
   * The first of `starts` that leaves room in `width` for how much XP is left after it, with
   * its unit where that fits too.
   */
  function withLeft(
    starts: readonly string[],
    xp: number,
    width: number,
  ): string {
    const lines = starts.flatMap((start) =>
      [' XP left', ' left'].map(
        (unit) => `${start}${t.text(number(xp))}${t.muted(unit)}`,
      ),
    );
    return (
      lines.find((line) => paint.width(line) <= width) ?? lines.at(-1) ?? ''
    );
  }

  /** A slayer's tiers as table lines: the column titles, then a row each. */
  function tierLines(
    { tiers }: SlayerGoal,
    cursor: number,
    width: number,
  ): string[] {
    const rows = tiers.map(({ tier, xp, bosses, cost }) => [
      t.text(`Tier ${tier}`),
      t.muted(number(xp)),
      t.title(number(bosses)),
      cost.kind === 'coins'
        ? t.coins(number(cost.amount))
        : t.text(costText(cost, kit.named)),
    ]);
    // Columns sized to their content, the numbers right-aligned.
    const sized = (titles: readonly string[]) => {
      const lines = [titles.map((title) => t.subtle(title)), ...rows];
      const widths = titles.map((_, column) =>
        Math.max(...lines.map((line) => paint.width(line[column] ?? ''))),
      );
      const content = widths.reduce((sum, each) => sum + each, 3);
      const spare = (width - content) / (titles.length - 1);
      return { lines, widths, spare };
    };
    const full = sized(['Tier', 'XP each', 'Bosses', 'Cost']);
    const { lines, widths, spare } =
      full.spare >= 2 ? full : sized(['Tier', 'XP', 'Bosses', 'Cost']);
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
      const selected = index - 1 === cursor;
      return fill(
        `${selected ? t.accent('▌') : ' '}  ${line}`,
        width,
        selected ? colours.selection : colours.canvas,
      );
    });
  }

  /** A page's body, the body line of its selected row, and its own keys. */
  type Body = {
    readonly lines: readonly string[];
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
    const current = (level: number) => t.text(`Level ${level}`);
    if (goal.tiers.length === 0) {
      return {
        lines: [
          line('You have', `${have}  ${current(goal.level)}`),
          line('Reach', t.success(`Level ${goal.level} is the highest`)),
        ],
        selected: undefined,
        keys: [['0–9', 'your XP']],
      };
    }
    const reach = picked(`Level ${goal.level}`);
    const room = Math.max(paint.width(have), paint.width(reach));
    const head = [
      line(
        'You have',
        `${pad(have, room)}  ${current(slayerLevel(slayer, xp))}`,
      ),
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

  function curveBody(screen: LevelScreen, xp: number, width: number): Body {
    const { start, level, xpNeeded } = curveGoalOn(catalog, screen.reach, xp);
    const on = CURVE_ROWS[screen.cursor];
    const lines = CURVE_ROWS.map((row) => {
      const selected = row === on;
      const surface = selected ? colours.selection : colours.canvas;
      const field = selected ? screen.field : undefined;
      const typing = field && typed(field, surface);
      const label = `${selected ? t.accent('▌') : ' '}  ${t.muted(LABELS[row].padEnd(10))}  `;
      const texts = {
        level: () => label + (typing ?? picked(number(start.level))),
        xp: () =>
          `${label}${typing ?? t.text(number(start.xpIntoLevel))}${t.muted(` / ${number(start.xpForNextLevel)}`)}`,
        // What is left is to the level saved, not the one being typed.
        reach: () =>
          typing
            ? label + typing
            : withLeft(
                [`${label}${picked(number(level))}   `],
                xpNeeded,
                width,
              ),
      };
      return fill(texts[row](), width, surface);
    });
    return {
      lines,
      selected: screen.cursor,
      keys: [['↑↓', 'row'], on === 'xp' ? ['0–9', 'XP'] : ['←→ 0–9', 'level']],
    };
  }

  /**
   * A level page for the player's total XP, in `rows` lines. The smallest window holds all of
   * the largest one, a slayer with five tiers, so nothing scrolls.
   */
  function levels(
    screen: LevelScreen,
    xp: number,
    width: number,
    rows: number,
  ): {
    lines: string[];
    selectedLine: number | undefined;
    pageSize: PageSize | undefined;
  } {
    const { page, field } = screen;
    const { lines, selected, keys } =
      page.kind === 'slayer'
        ? slayerBody(screen, page.slayer, xp, width)
        : curveBody(screen, xp, width);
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
    const count = levelRows(screen);
    return {
      lines: region(rows, head, foot).join(lines),
      selectedLine: selected === undefined ? undefined : head.length + selected,
      pageSize: selected === undefined ? undefined : { up: count, down: count },
    };
  }

  return { levels, heading };
}
