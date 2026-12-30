// The quest log's home splash and its quest screen: the checklist and the strip under it.
import type { PlanStep, StepWay } from '@r0cksolid/emerald-core';
import { needed, needsOf } from '../../format-plan.ts';
import {
  durationText,
  firstWay,
  nounFor,
  number,
  plural,
} from '../../format-ways.ts';
import { fieldText } from '../number-field.ts';
import type { NumberField } from '../number-field.ts';
import { inHand, isStarted } from '../opened.ts';
import type { Progress } from '../opened.ts';
import { remaining } from '../quest.ts';
import type { Quest, Remaining, Row } from '../quest.ts';
import type { Flash, PageSize, Screen } from '../state.ts';
import { colours } from '../theme.ts';
import { coins, FIELD_HINTS, region, wayTag, windowTop } from './kit.ts';
import type { Kit } from './kit.ts';

/** What ticking a row off says was done with it, by its step's way. */
const VERB: Readonly<Record<StepWay['method'], string>> = {
  npcShopsAndTrades: 'bought',
  crafting: 'crafted',
  forging: 'forged',
  kat: 'upgraded',
  shardFusion: 'fused',
  anvil: 'combined',
  brewing: 'brewed',
};

/** The heading over a checklist row: Gather over the first row unless it is a step, and Make, in order over the first step. */
function headingAt(rows: readonly Row[], index: number): string | undefined {
  const row = rows[index];
  if (row?.kind === 'step') {
    return rows[index - 1]?.kind === 'step' ? undefined : 'Make, in order';
  }
  return index === 0 ? 'Gather' : undefined;
}

/** Requirements on one line under Needs. */
const needsLine = (needs: readonly string[]) => needs.join(' · ');

/** The coins `runs` runs of a step cost. */
const coinsFor = (step: PlanStep, runs: number) =>
  (step.coins / step.runs) * runs;

/** The keys the hint line names: those of an open field or question, else the quest's own. */
function keyHints(
  field: NumberField | undefined,
  flash: Flash | undefined,
  progress: Progress,
  canGoBack: boolean,
): readonly (readonly [string, string])[] {
  if (field) {
    return FIELD_HINTS;
  }
  if (flash?.kind === 'startOver') {
    return [
      ['⏎', 'start over'],
      ['esc', 'cancel'],
    ];
  }
  return [
    ['↑↓', 'move'],
    ['space', 'tick'],
    ['0–9', 'have'],
    ['⏎', 'ways'],
    ['^K', 'new quest'],
    ...(canGoBack ? [['esc', 'back'] as const] : []),
    ['q', 'quit'],
    ...(isStarted(progress) ? [['r', 'start over'] as const] : []),
  ];
}

/** The home splash and the quest screen, drawn with a kit. */
export function questView(kit: Kit) {
  const {
    paint,
    t,
    pad,
    fill,
    spread,
    rule,
    hints,
    input,
    nameOf,
    plainName,
    named,
    titled,
    header,
    buyText,
  } = kit;

  /**
   * The home splash, `rows` lines: the title, and the steps of a quest above the key
   * hints. `enter` is what Enter does in the palette over it, if anything.
   */
  function splash(
    width: number,
    rows: number,
    enter: string | undefined,
  ): string[] {
    const steps = [
      ['①', 'Name it', 'any item, ×N for more'],
      ['②', 'Work the list', 'materials, then each step'],
      ['③', 'Tick it off', 'watch coins and steps drain'],
    ] as const;
    const column = Math.floor((width - 4) / 3);
    // The steps sit three blank lines above the hints, on a window tall enough for them.
    const stepLines =
      rows >= 30
        ? [
            `  ${steps.map(([n, title]) => pad(`${t.accent(n)} ${t.title(title)}`, column)).join('')}`,
            `  ${steps.map(([, , note]) => pad(`  ${t.muted(note)}`, column)).join('')}`,
            '',
            '',
            '',
          ]
        : [];
    const foot = [
      ...stepLines,
      hints(
        [
          ['type', 'search'],
          ['↑↓', 'choose'],
          ...(enter ? [['⏎', enter] as const] : []),
          ['^C', 'quit'],
        ],
        width,
      ),
    ];
    return region(rows, [header()], foot).join([]);
  }

  /**
   * A row's tag: its step's way and the coins of its runs left, a material's first way and
   * the price of buying what is left of it, or `currency`.
   */
  function rowTag(row: Row, left: Remaining): string {
    switch (row.kind) {
      case 'step': {
        const spend = coinsFor(row.step, left.runs.get(row.item) ?? 0);
        return (
          t.muted(wayTag(row.step.way, nameOf)) +
          (spend > 0 ? t.subtle(' · ') + t.coins(coins(spend)) : '') +
          (row.step.requirement ? t.requirement(' ⚑') : '')
        );
      }
      case 'material': {
        const first = firstWay(row.ways);
        if (!first) {
          return t.danger('no known way');
        }
        const more = row.ways.length - 1;
        return (
          t.muted(wayTag(first, nameOf)) +
          (more > 0 ? t.subtle(` +${more}`) : '') +
          buyText(row, left.rest.get(row.item) ?? 0)
        );
      }
      case 'currency':
        return t.subtle('currency');
    }
  }

  /**
   * A row's first line after its selection bar: its check, count and name, then its tag.
   * A ticked or covered row shows its whole count, done; any other row what is left.
   */
  function rowParts(
    row: Row,
    left: Remaining,
    ticked: boolean,
  ): { item: string; tag: string } {
    const rest = left.rest.get(row.item) ?? 0;
    if (ticked) {
      return {
        item: `${t.success('☒')} ${t.subtle(`${number(row.count)}×`)} ${t.struck(plainName(row.item))}`,
        tag: t.success('✓ ') + t.subtle(plainTag(row)),
      };
    }
    if (rest === 0) {
      return {
        item: `${t.success('✓')} ${t.subtle(`${number(row.count)}×`)} ${t.subtle(plainName(row.item))}`,
        tag: t.subtle('covered'),
      };
    }
    const partial = rest < row.count;
    return {
      item:
        `${partial ? t.warning('◐') : t.muted('☐')} ${t.text(`${number(rest)}×`)} ${named(row.item)}` +
        (partial ? t.subtle(` of ${number(row.count)}`) : ''),
      tag: rowTag(row, left),
    };
  }

  /** The same tag without colour, for a ticked row. */
  function plainTag(row: Row): string {
    if (row.kind === 'step') {
      return wayTag(row.step.way, nameOf);
    }
    if (row.kind === 'currency') {
      return 'currency';
    }
    const first = firstWay(row.ways);
    return first ? wayTag(first, nameOf) : '';
  }

  /**
   * What the last action did or asks, for the strip; `left` is what is left of `quest` now,
   * and `progress` what the player has of it.
   */
  function flashText(
    flash: Flash | undefined,
    quest: Quest,
    left: Remaining,
    progress: Progress,
  ): string {
    if (!flash) {
      return '';
    }
    const { done, counts } = progress;
    // The rows with a tick, a count or both, and whether any has only a count.
    const started = new Set([...done, ...counts.keys()]).size;
    const counted = started > done.size;
    switch (flash.kind) {
      case 'opened':
        if (started === 0) {
          return `${t.coins('★')} ${t.title('Quest accepted:')} ${named(flash.item)} ${t.muted(`×${number(flash.count)}`)}  ${t.subtle('· space ticks a row off')}`;
        }
        return `${t.coins('★')} ${t.title('Quest resumed:')} ${named(flash.item)} ${t.muted(`×${number(flash.count)} · ${left.finished}/${quest.rows.length}`)}`;
      case 'startOver':
        return `${t.title('Start over?')} ${t.muted(`It ${counted ? 'clears' : 'unticks'} ${plural(started, 'row')}.`)}`;
      case 'startedOver':
        // Starting over clears only what this window has seen, so anything left is news.
        if (started > 0) {
          return `${t.warning('↺')} ${t.title(`Another window ${counted ? 'changed' : 'ticked'} ${plural(started, 'row')}.`)} ${t.muted('The rest starts over.')}`;
        }
        return `${t.warning('↺')} ${t.title('Started over:')} ${named(quest.item)} ${t.muted(`×${number(quest.count)}`)}`;
      case 'ticked': {
        const { row, count } = flash;
        const verb =
          row.kind === 'step'
            ? VERB[row.step.way.method]
            : row.kind === 'material'
              ? 'gathered'
              : 'saved up';
        return (
          `${t.success('✓')} ${named(row.item)} ${t.muted(`×${number(count)} ${verb}`)}` +
          (flash.ready
            ? `   ${t.coins('✦')} ${t.text('Everything for')} ${named(flash.ready)} ${t.text('is ready!')}`
            : '')
        );
      }
      case 'unticked': {
        const { item } = flash.row;
        const held = counts.get(item);
        return `${t.warning('↺')} ${named(item)} ${t.muted(
          ((left.rest.get(item) ?? 0) > 0
            ? 'back on the list'
            : 'unticked, still covered') +
            (held === undefined ? '' : ` · ${number(held)} in hand`),
        )}`;
      }
      case 'counted': {
        // Another window's tick, or its newer count over a cleared one, stays.
        const { item } = flash.row;
        const ticked = done.has(item);
        const held = counts.get(item) ?? 0;
        const rest = left.rest.get(item) ?? 0;
        return `${t.warning('◐')} ${named(item)} ${t.muted(
          (ticked
            ? 'ticked'
            : `${number(held)} in hand · ${rest > 0 ? `${number(rest)} left` : 'covered'}`) +
            (ticked || held !== flash.count
              ? ' · changed by another window'
              : ''),
        )}`;
      }
      case 'complete':
        return `${t.coins('✦ ✧ ✦')}  ${t.title('QUEST COMPLETE')}  ${t.coins('✦ ✧ ✦')}  ${named(quest.item)}`;
    }
  }

  /**
   * What the selected row takes or is, for the strip under the checklist: a step's
   * requirement, then what its runs left take: its inputs, its currencies, then its coins,
   * as the plan lists its costs. The requirement leads, since a long line is cut short.
   */
  function rowText(row: Row, left: Remaining): string {
    if (row.kind === 'step') {
      const { step } = row;
      const runs = left.runs.get(row.item) ?? 0;
      const spend = coinsFor(step, runs);
      const takes = [
        ...[...step.inputs, ...step.currencies].map(
          (part) =>
            `${t.text(number((part.count / step.runs) * runs))} ${named(part.id)}`,
        ),
        ...(spend > 0 ? [t.coins(plural(spend, 'coin'))] : []),
      ].join(t.subtle(', '));
      const text =
        runs === 0
          ? t.subtle('needs nothing more')
          : `${t.subtle('takes')} ${takes || t.subtle('nothing')}`;
      const need = step.requirement
        ? `${t.requirement(`⚑ ${needed(step.requirement)}`)}  `
        : '';
      return `${need}${named(row.item)} ${text}`;
    }
    if (row.kind === 'currency') {
      return `${named(row.item)} ${t.subtle('a currency cost')}`;
    }
    const ways = row.ways.length;
    return `${named(row.item)} ${t.subtle(`raw material · ${plural(ways, 'way')} to get it`)}${buyText(row, left.rest.get(row.item) ?? 0)}${t.subtle(' · ⏎ to see them')}`;
  }

  /**
   * What the quest's steps need unlocked, at most `room` lines of `width` columns, each
   * requirement kept whole. When they don't all fit, the last line ends `+N more`.
   */
  function needsLines(quest: Quest, width: number, room: number): string[] {
    const needs = needsOf(
      quest.rows.flatMap((row) => (row.kind === 'step' ? [row.step] : [])),
    );
    const fits = (parts: readonly string[]) =>
      paint.width(needsLine(parts)) <= width;
    const packed: string[][] = [];
    for (const need of needs) {
      const line = packed.at(-1);
      if (line && fits([...line, need])) {
        line.push(need);
      } else {
        packed.push([need]);
      }
    }
    const shown = packed.slice(0, Math.max(0, room));
    const last = shown.at(-1);
    if (last && shown.length < packed.length) {
      const more = () => `+${needs.length - shown.flat().length} more`;
      while (last.length > 0 && !fits([...last, more()])) {
        last.pop();
      }
      last.push(more());
    }
    return shown.map(needsLine);
  }

  /**
   * The quest screen with the player's `progress` on it, scrolled from the screen's scroll to
   * keep the cursor's row in view, with its number field while one is open; `selectedLine` is
   * the first line of that row in `lines`, when it is drawn.
   */
  function quest(
    screen: Extract<Screen, { kind: 'quest' }>,
    progress: Progress,
    flash: Flash | undefined,
    canGoBack: boolean,
    width: number,
    rows: number,
  ): {
    lines: string[];
    scroll: number;
    selectedLine: number | undefined;
    pageSize: PageSize;
  } {
    const { quest, cursor, scroll, field } = screen;
    const { done, counts } = progress;
    const left = remaining(quest, inHand(progress));
    const total = quest.rows.length;
    const complete = left.finished === total;
    const head = [
      header(),
      '',
      `  ${t.coins('★')} ${titled(quest.item)}  ${t.title(`×${number(quest.count)}`)}`,
    ];
    const barWidth = Math.max(10, Math.min(48, width - 40));
    const share = left.finished / total;
    const filled = Math.round(share * barWidth);
    const bar = complete
      ? t.coins('█'.repeat(barWidth))
      : t.success('█'.repeat(filled)) + t.subtle('░'.repeat(barWidth - filled));
    head.push(
      `  ${bar}  ${t.title(`${Math.floor(share * 100)}%`)}  ${t.muted(`${left.finished}/${total} ${nounFor(total, 'objective')}`)}`,
    );
    const dot = t.subtle('  ·  ');
    // Coins and station time are the snapshot's base values: pet and upgrade reductions
    // are not modelled, and station times are summed rather than run side by side.
    head.push(
      complete
        ? `  ${t.coins('✦')} ${t.title('Quest complete!')} ${t.text('Your')} ${named(quest.item)} ${t.text('is ready.')} ${t.muted('Ctrl+K for the next one.')}`
        : `  ${t.coins('◎')} ${left.coins > 0 ? `${t.coins(coins(left.coins))} ${t.muted(`base ${nounFor(left.coins, 'coin')} left`)}` : t.muted('no coins needed')}` +
            `${dot}${t.text('▣')} ${t.title(String(left.steps))} ${t.muted(nounFor(left.steps, 'step'))}` +
            `${dot}${t.text('◇')} ${t.title(String(left.materials))} ${t.muted(nounFor(left.materials, 'material'))}` +
            (left.seconds > 0
              ? `${dot}${t.text('◷')} ${t.title(durationText(left.seconds))} ${t.muted('base station time')}`
              : ''),
      '',
    );

    const selectedRow = quest.rows[cursor];
    const strip =
      field && selectedRow
        ? `${t.text('How many')} ${named(selectedRow.item)} ${t.text('do you have?')}`
        : flashText(flash, quest, left, progress) ||
          (selectedRow ? rowText(selectedRow, left) : '');
    const foot = [
      t.border('─'.repeat(width)),
      `  ${strip}`,
      hints(keyHints(field, flash, progress, canGoBack), width),
    ];

    const screenRegion = region(rows, head, foot);
    // The checklist's rule takes one of the body's rows.
    const view = Math.max(1, screenRegion.bodyRows - 1);
    // Needs can't be selected, so it takes only the lines the window has to spare while the
    // first row is selected: all but the two headings, the blank line between them, the
    // row's two lines and the one below it.
    const needs = needsLines(quest, width - 5, view - 6);
    const body =
      needs.length > 0
        ? [
            fill(`  ${t.heading('Needs')}`, width),
            ...needs.map((line, index) =>
              fill(
                `  ${t.requirement(`${index === 0 ? '⚑' : ' '} ${line}`)}`,
                width,
              ),
            ),
          ]
        : [];
    // Every row is two lines, its item then what it is for, under its section's heading.
    const starts: number[] = [];
    quest.rows.forEach((row, index) => {
      const heading = headingAt(quest.rows, index);
      if (heading) {
        body.push(
          ...(body.length > 0 ? [fill('', width)] : []),
          fill(`  ${t.heading(heading)}`, width),
        );
      }
      starts.push(body.length);
      const selected = index === cursor;
      const surface = selected ? colours.selection : colours.canvas;
      const marker = selected ? t.accent('▌') : ' ';
      const { item, tag } =
        selected && field
          ? {
              item: `${t.accent('✎')} ${input(fieldText(field), surface)}${t.subtle(` of ${number(row.count)}×`)} ${named(row.item)}`,
              tag: '',
            }
          : rowParts(row, left, done.has(row.item));
      const held = done.has(row.item) ? undefined : counts.get(row.item);
      // The count leads, since the names after it can be cut short.
      const forText =
        (held === undefined ? '' : `${number(held)} in hand · `) +
        (row.usedBy.length > 0
          ? `for ${row.usedBy.map(plainName).join(', ')}`
          : 'the quest');
      // The item keeps its whole name and count; a tag too wide to sit beside it is dropped.
      body.push(
        fill(
          spread(`${marker} ${item}`, `${tag} `, width, 'right'),
          width,
          surface,
        ),
        fill(`${marker}     ${t.subtle(forText)}`, width, surface),
      );
    });

    // The selected row's two lines stay in view, with a line above and below them; the first
    // row brings everything above it, which no other row would show.
    const at = starts[cursor] ?? 0;
    const above = cursor === 0 ? at : 1;
    const top = windowTop(scroll, at, view, body.length, above, 2);
    const selectedLine =
      selectedRow && at >= top && at < top + view
        ? head.length + 1 + at - top
        : undefined;
    const list = [
      fill(rule(t.border('──') + t.heading(' Checklist '), width), width),
      ...body.slice(top, top + view),
    ];
    while (list.length < view + 1) {
      list.push(fill('', width));
    }
    // A page moves by the rows in view, not their headings or second lines, but no further
    // than the window it lands in can reach back: down, to the last row whose window, with
    // its two lines below the cursor, still shows the next row below; up, to the first row
    // whose window, from its line above the cursor or from the top for the first row, still
    // shows the next row above. A section heading between them would otherwise leave a row
    // drawn in neither window.
    const shown = starts.flatMap((start, index) =>
      start >= top && start < top + view ? [index] : [],
    );
    const lineBelow = starts[(shown.at(-1) ?? cursor) + 1];
    const lineAbove = starts[(shown[0] ?? cursor) - 1];
    const down =
      lineBelow === undefined
        ? shown.length
        : starts.findLastIndex((start) => start < lineBelow + view - 2) -
          cursor;
    const up =
      lineAbove === undefined
        ? shown.length
        : cursor -
          starts.findIndex(
            (start, index) => (index === 0 ? 0 : start - 1) + view > lineAbove,
          );
    return {
      lines: screenRegion.join(list),
      scroll: top,
      selectedLine,
      pageSize: {
        up: Math.max(1, Math.min(shown.length, up)),
        down: Math.max(1, Math.min(shown.length, down)),
      },
    };
  }

  return { splash, quest };
}
