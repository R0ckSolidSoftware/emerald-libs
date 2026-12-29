// The ways overlay: every way to get a checklist row's item, a shard's fusion options, and what
// uses it.
import { nounFor, number } from '../../format-ways.ts';
import type { Target } from '../../format-ways.ts';
import type { Row } from '../quest.ts';
import type { PageSizes, Ways } from '../state.ts';
import { colours } from '../theme.ts';
import { waysSectionsOf } from '../ways.ts';
import { wayTag } from './kit.ts';
import type { Kit } from './kit.ts';

/**
 * A row's lines in the overlay's content: its own from `own` to before `end`, and from
 * `start` the headings over it, which for the first row take in the title too. Each starts
 * where the one before it ends, so together they leave no line out.
 */
type Span = {
  readonly start: number;
  readonly own: number;
  readonly end: number;
};

/**
 * Where a window of `view` lines over `length` sits to show the selected span, moving as
 * little as it can from `scroll`, and the page size there. A span that fits is shown whole;
 * a taller one scrolls between its two ends. With no spans, the whole content is one.
 */
function spanWindow(
  spans: readonly Span[],
  cursor: number,
  scroll: number,
  view: number,
  length: number,
): { top: number; pageSize: NonNullable<PageSizes['ways']> } {
  const { start, end } = spans[cursor] ?? { start: 0, end: length };
  const low = Math.min(start, end - view);
  const high = Math.max(start, end - view);
  const top = Math.max(
    0,
    Math.min(length - view, Math.max(low, Math.min(high, scroll))),
  );
  const hidden = {
    up: Math.max(0, top - start),
    down: Math.max(0, end - top - view),
  };
  // A page lands on the furthest row whose window still meets this one, so it leaves no line
  // between them undrawn.
  const up = spans.findIndex((span) => span.start >= top - view);
  const down = spans.findLastIndex((span) => span.end <= top + 2 * view);
  return {
    top,
    pageSize: {
      up: hidden.up > 0 ? view : Math.max(1, cursor - up),
      down: hidden.down > 0 ? view : Math.max(1, down - cursor),
      hidden,
    },
  };
}

/** The ways overlay, drawn with a kit. */
export function waysView(kit: Kit) {
  const { catalog, paint, t, pad, fill, band, hints, buyText } = kit;
  const { nameOf, plainName, titled } = kit;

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
   * The hint for Enter on a row, `width` columns at most: the picked thing it opens, and its
   * place among several. Undefined when the row leads nowhere.
   */
  function openHint(
    targets: readonly Target[],
    pick: number,
    width: number,
  ): string | undefined {
    const target = targets[pick];
    if (!target) {
      return undefined;
    }
    const place =
      targets.length > 1 ? `  ${pick + 1} of ${targets.length}` : '';
    const name = plainName(target.id);
    return `${paint.truncate(`open ${name}`, width - place.length)}${place}`;
  }

  /**
   * The overlay's lines, on the overlay surface, in a box of `rows` lines, scrolled from the
   * overlay's scroll to show the selected row and the headings that lead up to it, or as
   * much of them as fits. `left` is how many of the item are still to get, shown beside the
   * plan's count once ticks have reduced it. `scroll` and `pageSize` are what the frame
   * reports, and `selectedLine` is the first line of the selected row in `lines`, when it is
   * drawn.
   */
  function ways(
    { row, cursor, pick, scroll }: Ways,
    left: number,
    width: number,
    rows: number,
  ): {
    lines: string[];
    scroll: number;
    selectedLine: number | undefined;
    pageSize: PageSizes['ways'];
  } {
    const sections = waysSectionsOf(
      catalog,
      row,
      { dim: t.muted, tag: t.tag },
      kit,
    );
    const requirement = row.kind === 'step' ? row.step.requirement : undefined;
    const boxWidth = Math.min(100, width - 6);
    const inner = boxWidth - 4;
    const on = colours.overlay;
    const edge = (text: string) =>
      fill(t.border('│ ') + pad(text, inner) + t.border(' │'), boxWidth, on);

    const content = [
      titled(row.item),
      t.muted(`plan needs ${number(row.count)}`) +
        t.subtle(' · ') +
        kindText(row) +
        (left < row.count
          ? t.subtle(' · ') + t.text(`${number(left)} left`)
          : ''),
      ...(requirement ? [t.requirement(`⚑ ${requirement}`)] : []),
    ].flatMap((line) => paint.wrap(line, inner));
    const spans: Span[] = [];
    let targets: readonly Target[] = [];
    for (const { heading, rows: sectionRows } of sections) {
      content.push('');
      if (heading) {
        content.push(...paint.wrap(t.heading(heading), inner));
      }
      for (const line of sectionRows) {
        const selected = spans.length === cursor;
        const marker = selected ? t.accent('▌') : ' ';
        const own = content.length;
        const text = heading
          ? `${t.text('•')} ${line.text}`
          : t.danger(line.text);
        content.push(
          ...paint.wrap(text, inner - 6).map((part, index) => {
            const drawn = `${marker} ${index > 0 ? '    ' : ''}${part}`;
            return selected
              ? band(pad(drawn, inner), colours.selection, on)
              : drawn;
          }),
        );
        spans.push({ start: spans.at(-1)?.end ?? 0, own, end: content.length });
        if (selected) {
          targets = line.targets;
        }
      }
    }

    // The hint line's own chrome around its first label takes 7 columns.
    const opens = openHint(targets, pick, inner - 7);
    const foot = [
      fill(t.border(`├${'─'.repeat(boxWidth - 2)}┤`), boxWidth, on),
      edge(
        hints(
          [
            ...(opens ? [['⏎', opens] as const] : []),
            ...(targets.length > 1 ? [['←→', 'pick'] as const] : []),
            ['↑↓', 'move'],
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
    const { top, pageSize } = spanWindow(
      spans,
      cursor,
      scroll,
      view,
      content.length,
    );
    const own = spans[cursor]?.own;
    const more =
      content.length > view
        ? ` ${top + 1}–${Math.min(content.length, top + view)} of ${content.length} `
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
        ...content.slice(top, top + view).map(edge),
        ...foot,
      ],
      scroll: top,
      selectedLine:
        own !== undefined && own >= top && own < top + view
          ? 1 + own - top
          : undefined,
      pageSize,
    };
  }

  return { ways };
}
