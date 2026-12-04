// The ways overlay: every way to get a tree node's item, a shard's fusion options, and what
// uses it.
import { itemWays } from '@r0cksolid/emerald-core';
import {
  fusionOptionLines,
  NO_WAY,
  number,
  waySections,
} from '../../format-ways.ts';
import type { Node } from '../quest.ts';
import { colours } from '../theme.ts';
import { wayTag, type Kit } from './kit.ts';

/** The ways overlay, drawn with a kit. */
export function waysView(kit: Kit) {
  const { catalog, paint, t, pad, fill, hints, named, buyText } = kit;

  /** What a node is: its step's plan, a raw material and its price, or a currency. */
  function kindText(node: Node): string {
    switch (node.kind) {
      case 'step':
        return t.muted(
          `plan: ${wayTag(node.step.way)} · ${number(node.runs)} run${node.runs === 1 ? '' : 's'}${node.shared ? ' (shared)' : ''}`,
        );
      case 'material':
        return t.muted('raw material') + buyText(node, node.count);
      case 'currency':
        return t.muted('currency');
    }
  }

  /**
   * The overlay's lines, on the overlay surface, in a box of `rows` lines, scrolled down
   * `scroll` lines at most; `scroll` comes back clamped to the content, and `pageSize` is
   * how many content lines it shows at once.
   */
  function ways(
    node: Node,
    width: number,
    rows: number,
    scroll: number,
  ): { lines: string[]; scroll: number; pageSize: number } {
    const sections = waySections(
      itemWays(catalog, node.item),
      { dim: t.muted, tag: t.tag },
      catalog,
      (id) => named(id),
    );
    const uses = [
      ...new Set(catalog.usesOf(node.item).map((recipe) => recipe.output)),
    ];
    const step = node.kind === 'step' ? node.step : undefined;
    const options =
      node.kind === 'material' ? node.fusionOptions : step?.fusionOptions;
    const need =
      node.kind === 'step' && node.shared
        ? `need ${number(node.count)} of ${number(node.step.count)}`
        : `need ${number(node.count)}`;
    // Only a material can lack a way: a currency is earned, and a step is planned by one.
    const wayLines =
      sections.length === 0 && node.kind === 'material'
        ? [t.danger(NO_WAY)]
        : sections.flatMap(({ heading, lines }, index) => [
            ...(index > 0 ? [''] : []),
            t.heading(heading),
            ...lines.map((line) => `  ${t.text('•')} ${line}`),
          ]);
    const content = [
      `${named(node.item, true)}  ${t.subtle(node.item)}`,
      t.muted(need) + t.subtle(' · ') + kindText(node),
      ...(step?.requirement ? [t.requirement(`⚑ ${step.requirement}`)] : []),
      ...(wayLines.length > 0 ? ['', ...wayLines] : []),
      ...(options
        ? [
            '',
            t.heading('Fusion options'),
            ...fusionOptionLines(options, (id) => named(id)).map(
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
              .map((id) => named(id))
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
