// The quest log's home splash and its quest screen: the recipe tree, the Gather panel and
// the strip under them.
import type { StepWay } from '@r0cksolid/emerald-core';
import { durationText, firstWay, number } from '../../format-ways.ts';
import { remaining, subtree, visibleRows } from '../quest.ts';
import type { Node, Quest, Remaining } from '../quest.ts';
import type { Flash, Screen } from '../state.ts';
import { colours } from '../theme.ts';
import { coins, region, wayTag, windowTop } from './kit.ts';
import type { Kit } from './kit.ts';

/** What ticking a node off says was done with it, by its step's way. */
const VERB: Readonly<Record<StepWay['method'], string>> = {
  npcShopsAndTrades: 'bought',
  crafting: 'crafted',
  forging: 'forged',
  kat: 'upgraded',
  shardFusion: 'fused',
};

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
    nameOf,
    named,
    titled,
    header,
    buyText,
  } = kit;

  /** The home splash, `rows` lines: the title, and the steps of a quest above the key hints. */
  function splash(width: number, rows: number): string[] {
    const steps = [
      ['①', 'Name it', 'any item, ×N for more'],
      ['②', 'Follow the tree', 'every step to raw materials'],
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
          ['⏎', 'start quest'],
          ['^C', 'quit'],
        ],
        width,
      ),
    ];
    return region(rows, [header()], foot).join([]);
  }

  /** A tree node's tag: its step's way and coins, a material's first way, or `currency`. */
  function nodeTag(node: Node): string {
    switch (node.kind) {
      case 'step': {
        const spend = Math.round(node.coins);
        return (
          t.muted(wayTag(node.step.way, nameOf)) +
          (spend > 0 ? t.subtle(' · ') + t.coins(coins(spend)) : '') +
          (node.step.requirement ? t.requirement(' ⚑') : '')
        );
      }
      case 'material': {
        const first = firstWay(node.ways);
        if (!first) {
          return t.danger('no known way');
        }
        const more = node.ways.length - 1;
        return (
          t.muted(wayTag(first, nameOf)) +
          (more > 0 ? t.subtle(` +${more}`) : '')
        );
      }
      case 'currency':
        return t.subtle('currency');
    }
  }

  /** The same tag without colour, for a done row. */
  function plainTag(node: Node): string {
    if (node.kind === 'step') {
      return wayTag(node.step.way, nameOf);
    }
    if (node.kind === 'currency') {
      return 'currency';
    }
    const first = firstWay(node.ways);
    return first ? wayTag(first, nameOf) : '';
  }

  function flashText(flash: Flash | undefined, quest: Quest): string {
    if (!flash) {
      return '';
    }
    switch (flash.kind) {
      case 'accepted':
        return `${t.coins('★')} ${t.title('Quest accepted:')} ${named(flash.item)} ${t.muted(`×${number(flash.count)}`)}  ${t.subtle('· space ticks a step off')}`;
      case 'ticked': {
        const { node } = flash;
        const verb =
          node.kind === 'step'
            ? VERB[node.step.way.method]
            : node.kind === 'material'
              ? 'gathered'
              : 'saved up';
        return (
          `${t.success('✓')} ${named(node.item)} ${t.muted(`×${number(node.count)} ${verb}`)}` +
          (flash.ready
            ? `   ${t.coins('✦')} ${t.text('Everything for')} ${named(flash.ready)} ${t.text('is ready!')}`
            : '')
        );
      }
      case 'unticked':
        return `${t.warning('↺')} ${named(flash.node.item)} ${t.muted('back on the list')}`;
      case 'complete':
        return `${t.coins('✦ ✧ ✦')}  ${t.title('QUEST COMPLETE')}  ${t.coins('✦ ✧ ✦')}  ${named(quest.item)}`;
    }
  }

  /** What the selected row takes or is, for the strip under the tree. */
  function rowText(node: Node): string {
    if (node.kind === 'step') {
      // The node's children carry this branch's counts, as the tree shows them: its inputs,
      // then its currencies. Its coins come last, as the plan lists a step's costs: a
      // shared step's whole coins, marked shared as the ways overlay marks its runs, since
      // one purchase can serve several branches and their rounded shares would overstate it.
      const spend = Math.round(node.shared ? node.step.coins : node.coins);
      const takes = [
        ...node.children.map(
          (child) => `${t.text(number(child.count))} ${named(child.item)}`,
        ),
        ...(spend > 0
          ? [
              t.coins(`${number(spend)} coin${spend === 1 ? '' : 's'}`) +
                (node.shared ? t.subtle(' (shared)') : ''),
            ]
          : []),
      ].join(t.subtle(', '));
      // A step with inputs but none in this branch is made by another branch's runs.
      const covered =
        node.step.inputs.length > 0
          ? 'nothing more: another branch makes these'
          : 'nothing';
      return `${named(node.item)} ${t.subtle('takes')} ${takes || t.subtle(covered)}${node.step.requirement ? `  ${t.requirement(`⚑ ${node.step.requirement}`)}` : ''}`;
    }
    if (node.kind === 'currency') {
      return `${named(node.item)} ${t.subtle('a currency cost')}`;
    }
    const ways = node.ways.length;
    return `${named(node.item)} ${t.subtle(`raw material · ${ways} way${ways === 1 ? '' : 's'} to get it`)}${buyText(node, node.count)}${t.subtle(' · ⏎ to see them')}`;
  }

  /**
   * A Gather entry's second line: the material's tag, cut to leave room for its whole
   * price, which matters more than the tag's mob name.
   */
  function gatherTag(node: Node, count: number, side: number): string {
    const indent = '     ';
    const buy = buyText(node, count);
    const room = side - indent.length - paint.width(buy);
    return `${indent}${paint.truncate(nodeTag(node), room)}${buy}`;
  }

  /**
   * The Gather panel beside the tree on a wide window, `side` columns wide: its heading
   * over at most `rows` lines of what is left to gather and the coins left to spend.
   */
  function gatherPanel(left: Remaining, side: number, rows: number): string[] {
    const materialsLeft = left.gather.filter((each) => each.left > 0).length;
    const gather = left.gather.toSorted(
      (a, b) => Number(a.left === 0) - Number(b.left === 0),
    );
    const entries = gather.map(({ node, total: all, left: rest }) =>
      rest === 0
        ? [
            ` ${t.success('✓')} ${t.subtle(`${number(all)}×`)} ${t.struck(nameOf(node.item))}`,
          ]
        : [
            ` ${t.muted('○')} ${t.title(number(rest))} ${named(node.item)}${rest < all ? t.subtle(` of ${number(all)}`) : ''}`,
            gatherTag(node, rest, side),
          ],
    );
    const panel: string[] = [];
    let shown = 0;
    for (const entry of entries) {
      const reserve = shown < entries.length - 1 ? 1 : 0;
      if (panel.length + entry.length > rows - reserve) {
        break;
      }
      panel.push(...entry);
      shown++;
    }
    if (shown < entries.length) {
      panel.push(t.subtle(`   … ${entries.length - shown} more`));
    }
    if (left.coins > 0 && panel.length + 3 <= rows) {
      panel.push(
        '',
        ` ${t.coins('◎')} ${t.coins(coins(left.coins))} ${t.muted('coins to spend')}`,
      );
    }
    return [
      fill(
        t.heading(' Gather ') +
          t.muted(`${materialsLeft} of ${left.gather.length} left`),
        side,
        colours.inset,
      ),
      ...panel.map((line) => fill(line, side, colours.inset)),
    ];
  }

  /**
   * The quest screen, scrolled from the screen's scroll to keep the cursor's row in view;
   * `selectedLine` is that row's index in `lines`, when it is drawn.
   */
  function quest(
    screen: Extract<Screen, { kind: 'quest' }>,
    flash: Flash | undefined,
    canGoBack: boolean,
    width: number,
    rows: number,
  ): {
    lines: string[];
    scroll: number;
    selectedLine: number | undefined;
    pageSize: number;
  } {
    const { quest, done, folded, cursor, scroll } = screen;
    const left = remaining(quest, done);
    const total = quest.nodes.length;
    const complete = left.ticked === total;
    const head = [
      header(),
      '',
      `  ${t.coins('★')} ${titled(quest.item)}  ${t.title(`×${number(quest.count)}`)}`,
    ];
    const barWidth = Math.max(10, Math.min(48, width - 40));
    const progress = left.ticked / total;
    const filled = Math.round(progress * barWidth);
    const bar = complete
      ? t.coins('█'.repeat(barWidth))
      : t.success('█'.repeat(filled)) + t.subtle('░'.repeat(barWidth - filled));
    head.push(
      `  ${bar}  ${t.title(`${Math.floor(progress * 100)}%`)}  ${t.muted(`${left.ticked}/${total} objectives`)}`,
    );
    const dot = t.subtle('  ·  ');
    const materialsLeft = left.gather.filter((each) => each.left > 0).length;
    // Coins and station time are the snapshot's base values: pet and upgrade reductions
    // are not modelled, and station times are summed rather than run side by side.
    head.push(
      complete
        ? `  ${t.coins('✦')} ${t.title('Quest complete!')} ${t.text('Your')} ${named(quest.item)} ${t.text('is ready.')} ${t.muted('Ctrl+K for the next one.')}`
        : `  ${t.coins('◎')} ${left.coins > 0 ? `${t.coins(coins(left.coins))} ${t.muted('base coins left')}` : t.muted('no coins needed')}` +
            `${dot}${t.text('▣')} ${t.title(String(left.steps))} ${t.muted('steps')}` +
            `${dot}${t.text('◇')} ${t.title(String(materialsLeft))} ${t.muted('materials')}` +
            (left.seconds > 0
              ? `${dot}${t.text('◷')} ${t.title(durationText(left.seconds))} ${t.muted('base station time')}`
              : ''),
      '',
    );

    // The tree, with a Gather panel beside it on a wide window.
    const side = width >= 110 ? 38 : 0;
    const treeWidth = width - (side > 0 ? side + 1 : 0);
    const visible = visibleRows(quest, folded);
    const row = visible[cursor];
    const strip = flashText(flash, quest) || (row ? rowText(row.node) : '');
    const foot = [
      t.border('─'.repeat(width)),
      `  ${strip}`,
      hints(
        [
          ['↑↓', 'move'],
          ['space', 'tick'],
          ['⏎', 'ways'],
          ['←→', 'fold'],
          ['^K', 'new quest'],
          ...(canGoBack ? [['esc', 'back'] as const] : []),
          ['c', 'collapse'],
          ['e', 'expand'],
          ['q', 'quit'],
        ],
        width,
      ),
    ];
    const screenRegion = region(rows, head, foot);
    // The tree's rule takes one of the body's rows.
    const view = Math.max(1, screenRegion.bodyRows - 1);
    // A row stays in view above and below the cursor, so the tree reads on.
    const top = windowTop(scroll, cursor, view, visible.length, 1, 1);
    // The tree's rows start below its rule.
    const selectedLine =
      row && cursor >= top && cursor < top + view
        ? head.length + 1 + cursor - top
        : undefined;
    const tree = [
      fill(
        rule(
          t.border('──') +
            t.heading(' Recipe tree ') +
            t.subtle(
              `${visible.length} rows${visible.length > view ? ` · ${top + 1}–${Math.min(visible.length, top + view)}` : ''} `,
            ),
          treeWidth,
        ),
        treeWidth,
      ),
      ...visible.slice(top, top + view).map(({ node, guides }, offset) => {
        const isDone = done.has(node.key);
        const partial =
          !isDone && subtree(node).some((each) => done.has(each.key));
        const marker =
          node.children.length > 0
            ? folded.has(node.key)
              ? '▸'
              : '▾'
            : node.depth === 0
              ? '•'
              : '─';
        const check = isDone
          ? t.success('☒')
          : partial
            ? t.warning('◐')
            : t.muted('☐');
        const name = isDone ? t.struck(nameOf(node.item)) : named(node.item);
        const count = isDone
          ? t.subtle(`${number(node.count)}×`)
          : t.text(`${number(node.count)}×`);
        const hidden =
          folded.has(node.key) && node.children.length > 0
            ? t.subtle(` (${subtree(node).length - 1})`)
            : '';
        const selected = top + offset === cursor;
        const line = spread(
          `${selected ? t.accent('▌') : ' '}${t.border(guides)}${t.subtle(marker)} ${check} ${count} ${name}${hidden}`,
          `${isDone ? t.success('✓ ') + t.subtle(plainTag(node)) : nodeTag(node)} `,
          treeWidth,
        );
        return fill(
          line,
          treeWidth,
          selected ? colours.selection : colours.canvas,
        );
      }),
    ];
    while (tree.length < view + 1) {
      tree.push(fill('', treeWidth));
    }
    const sideLines = side > 0 ? gatherPanel(left, side, view) : [];
    return {
      lines: screenRegion.join(
        side > 0
          ? tree.map(
              (line, index) =>
                line +
                fill(t.border('│'), 1) +
                (sideLines[index] ?? fill('', side, colours.inset)),
            )
          : tree,
      ),
      scroll: top,
      selectedLine,
      pageSize: view,
    };
  }

  return { splash, quest };
}
