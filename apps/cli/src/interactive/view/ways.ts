// The ways overlay: every way to get a tree node's item, a shard's fusion options, and what
// uses it.
import { itemWays, listWays } from '@r0cksolid/emerald-core';
import { fusionOptionLines, number, waySections } from '../../format-ways.ts';
import type { Node } from '../quest.ts';
import { colours } from '../theme.ts';
import { wayTag, type Kit } from './kit.ts';

/** The ways overlay, drawn with a kit. */
export function waysView(kit: Kit) {
  const { catalog, paint, t, pad, fill, hints, named, buyText } = kit;

  /** The overlay's lines, on the overlay surface, scrolled down `scroll` lines at most. */
  function ways(
    node: Node,
    width: number,
    height: number,
    scroll: number,
  ): { lines: string[]; scroll: number } {
    const sections = waySections(listWays(itemWays(catalog, node.item)), (id) =>
      named(id),
    );
    const uses = [
      ...new Set(catalog.usesOf(node.item).map((recipe) => recipe.output)),
    ];
    const step = node.kind === 'step' ? node.step : undefined;
    const options =
      node.kind === 'material' ? node.fusionOptions : step?.fusionOptions;
    const runs =
      node.kind === 'step' ? Math.ceil(node.step.runs * node.share) : 0;
    const content = [
      `${named(node.item, true)}  ${t.subtle(node.item)}`,
      t.muted(`need ${number(node.count)}`) +
        t.subtle(' · ') +
        (step
          ? t.muted(
              `plan: ${wayTag(step.way)} · ${number(runs)} run${runs === 1 ? '' : 's'}`,
            )
          : t.muted('raw material') + buyText(node, node.count)),
      ...(step?.requirement ? [t.requirement(`⚑ ${step.requirement}`)] : []),
      '',
      ...(sections.length === 0 ? [t.danger('No known way to get it.')] : []),
      ...sections.flatMap(({ heading, lines }, index) => [
        ...(index > 0 ? [''] : []),
        t.heading(heading),
        ...lines.map((line) => `  ${t.text('•')} ${line}`),
      ]),
      ...(options
        ? [
            '',
            t.heading('Fusion options'),
            ...fusionOptionLines(options, {
              name: (id) => named(id),
              planned: step?.way.method === 'shardFusion',
            }).map((line) => `  ${t.text('•')} ${line}`),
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
    const view = Math.max(1, height - 8);
    const wrapped = content.flatMap((line) => {
      const indent = line.startsWith('  ') ? '      ' : '';
      return paint
        .wrap(line, inner - indent.length)
        .map((part, index) => (index > 0 ? indent + part : part));
    });
    const top = Math.max(0, Math.min(wrapped.length - view, scroll));
    const edge = (text: string) =>
      fill(t.border('│ ') + pad(text, inner) + t.border(' │'), boxWidth, on);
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
      ],
      scroll: top,
    };
  }

  return { ways };
}
