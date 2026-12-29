// The ways overlay: every way to get a checklist row's item, a shard's fusion options, and what
// uses it.
import { itemWays } from '@r0cksolid/emerald-core';
import {
  fusionOptionLines,
  NO_WAY,
  nounFor,
  number,
  waySections,
} from '../../format-ways.ts';
import type { Row } from '../quest.ts';
import { colours } from '../theme.ts';
import { wayTag } from './kit.ts';
import type { Kit } from './kit.ts';

/** The ways overlay, drawn with a kit. */
export function waysView(kit: Kit) {
  const { catalog, paint, t, pad, fill, hints, buyText } = kit;
  const { nameOf, named, titled } = kit;

  /** What a row is: its step's way and runs, a raw material and its price, or a currency. */
  function kindText(row: Row): string {
    switch (row.kind) {
      case 'step':
        return t.muted(
          `${wayTag(row.step.way, nameOf)} · ${number(row.step.runs)} ${nounFor(row.step.runs, 'run')}`,
        );
      case 'material':
        return t.muted('raw material') + buyText(row, row.count);
      case 'currency':
        return t.muted('currency');
    }
  }

  /**
   * The overlay's lines, on the overlay surface, in a box of `rows` lines, scrolled down
   * `scroll` lines at most; `scroll` comes back clamped to the content, and `pageSize` is
   * how many content lines it shows at once. `left` is how many of the row's item are
   * still to get, shown beside the plan's count once ticks have reduced it.
   */
  function ways(
    row: Row,
    left: number,
    width: number,
    rows: number,
    scroll: number,
  ): { lines: string[]; scroll: number; pageSize: number } {
    const sections = waySections(
      itemWays(catalog, row.item),
      { dim: t.muted, tag: t.tag },
      kit,
    );
    const uses = [
      ...new Set(catalog.usesOf(row.item).map((recipe) => recipe.output)),
    ];
    const step = row.kind === 'step' ? row.step : undefined;
    const options =
      row.kind === 'material' ? row.fusionOptions : step?.fusionOptions;
    // Only a material can lack a way: a currency is earned, and a step is planned by one.
    const wayLines =
      sections.length === 0 && row.kind === 'material'
        ? [t.danger(NO_WAY)]
        : sections.flatMap(({ heading, lines }, index) => [
            ...(index > 0 ? [''] : []),
            t.heading(heading),
            ...lines.map((line) => `  ${t.text('•')} ${line}`),
          ]);
    const content = [
      titled(row.item),
      t.muted(`plan needs ${number(row.count)}`) +
        t.subtle(' · ') +
        kindText(row) +
        (left < row.count
          ? t.subtle(' · ') + t.text(`${number(left)} left`)
          : ''),
      ...(step?.requirement ? [t.requirement(`⚑ ${step.requirement}`)] : []),
      ...(wayLines.length > 0 ? ['', ...wayLines] : []),
      ...(options
        ? [
            '',
            t.heading('Fusion options'),
            ...fusionOptionLines(options, named).map(
              (line) => `  ${t.text('•')} ${line}`,
            ),
          ]
        : []),
      ...(uses.length > 0
        ? [
            '',
            t.heading('Also used in'),
            `  ${uses
              .slice(0, 6)
              .map(named)
              .join(
                t.subtle(', '),
              )}${uses.length > 6 ? t.subtle(` +${uses.length - 6} more`) : ''}`,
          ]
        : []),
    ];
    const boxWidth = Math.min(100, width - 6);
    const inner = boxWidth - 4;
    const on = colours.overlay;
    const edge = (text: string) =>
      fill(t.border('│ ') + pad(text, inner) + t.border(' │'), boxWidth, on);
    const foot = [
      fill(t.border(`├${'─'.repeat(boxWidth - 2)}┤`), boxWidth, on),
      edge(
        hints(
          [
            ['↑↓', 'scroll'],
            ['esc', 'back to the quest'],
          ],
          inner,
          on,
        ),
      ),
      fill(t.border(`╰${'─'.repeat(boxWidth - 2)}╯`), boxWidth, on),
    ];
    // The content scrolls between the title border and the foot.
    const view = Math.max(1, rows - 1 - foot.length);
    const wrapped = content.flatMap((line) => {
      const indent = line.startsWith('  ') ? '      ' : '';
      return paint
        .wrap(line, inner - indent.length)
        .map((part, index) => (index > 0 ? indent + part : part));
    });
    const top = Math.max(0, Math.min(wrapped.length - view, scroll));
    const more =
      wrapped.length > view
        ? ` ${top + 1}–${Math.min(wrapped.length, top + view)} of ${wrapped.length} `
        : '';
    return {
      lines: [
        fill(
          t.border('╭─') +
            t.heading(' Ways to get it ') +
            t.border('─'.repeat(Math.max(0, boxWidth - 20 - more.length))) +
            t.subtle(more) +
            t.border('─╮'),
          boxWidth,
          on,
        ),
        ...wrapped.slice(top, top + view).map(edge),
        ...foot,
      ],
      scroll: top,
      pageSize: view,
    };
  }

  return { ways };
}
