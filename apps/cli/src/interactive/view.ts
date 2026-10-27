// What the interactive mode shows for a state: the quest log, a mob's, NPC's or no-way
// item's page, the palette and the ways overlay, as lines exactly the window's size. Pure:
// the adapter supplies the Paint, and keeps the screen's scroll position the view returns.
import {
  itemWays,
  listWays,
  type DeepReadonly,
  type DropSource,
  type ItemCatalog,
  type ItemCategory,
  type NpcRecipe,
  type Rarity,
  type Recipe,
  type Way,
} from '@grind/core';
import {
  durationText,
  number,
  SKILL_NAMES,
  waySections,
} from '../format-ways.ts';
import { noteText, type Hunt } from './pages.ts';
import {
  remaining,
  subtree,
  visibleRows,
  type Node,
  type Quest,
} from './quest.ts';
import {
  entryId,
  hasNoWay,
  pageItems,
  parseQuery,
  type Entry,
  type Flash,
  type Screen,
  type State,
} from './state.ts';
import {
  colours,
  themed,
  type Paint,
  type Surface,
  type Theme,
} from './theme.ts';

/**
 * A drawn frame: exactly `height` lines, how far the screen's list is scrolled, and the
 * ways overlay's scroll clamped to its length.
 */
export type Frame = {
  readonly lines: readonly string[];
  readonly scroll: number;
  readonly waysScroll: number;
};

/** Coins as players write them: `850`, `1.2k`, `49.2M`, `1.5B`. */
function coins(value: number): string {
  if (value < 1_000) return `${value}`;
  const [divisor, unit] =
    value >= 1e9 ? [1e9, 'B'] : value >= 1e6 ? [1e6, 'M'] : [1e3, 'k'];
  const scaled = value / divisor;
  return `${scaled.toFixed(scaled < 10 ? 2 : 1).replace(/\.?0+$/, '')}${unit}`;
}

/**
 * The first line of a window of `view` lines over `length` that shows line `at` with
 * `above` lines above it and `below` below, moving as little as it can from `scroll`.
 */
const windowTop = (
  scroll: number,
  at: number,
  view: number,
  length: number,
  above: number,
  below: number,
) =>
  Math.max(
    0,
    Math.min(
      Math.max(0, length - view),
      Math.min(at - above, Math.max(scroll, at - view + 1 + below)),
    ),
  );

/** A way in a word or two, as a tree row's tag. */
const SHORT: Readonly<Record<Way['method'], string>> = {
  gathering: 'gather',
  mobDrops: 'drop',
  slayers: 'slayer',
  dungeons: 'dungeon',
  glaciteMineshafts: 'mineshaft',
  treeGifts: 'tree gift',
  hunting: 'hunt',
  npcShopsAndTrades: 'buy',
  openingContainers: 'open',
  crafting: 'craft',
  forging: 'forge',
  kat: 'kat',
  shardFusion: 'fuse',
};

/** What ticking a node off says was done with it, by its step's way. */
const VERB: Readonly<Record<Way['method'], string>> = {
  gathering: 'gathered',
  mobDrops: 'farmed',
  slayers: 'farmed',
  dungeons: 'looted',
  glaciteMineshafts: 'looted',
  treeGifts: 'gathered',
  hunting: 'hunted',
  npcShopsAndTrades: 'bought',
  openingContainers: 'opened',
  crafting: 'crafted',
  forging: 'forged',
  kat: 'upgraded',
  shardFusion: 'fused',
};

/** What each category is called on a palette row. */
const KIND: Readonly<Record<ItemCategory, string>> = {
  item: 'item',
  pet: 'pet',
  minion: 'minion',
  enchantedBook: 'book',
  shard: 'shard',
  npc: 'NPC',
  mob: 'mob',
  skin: 'skin',
  furniture: 'furniture',
};

/** A way's tag, such as `buy · Pearl Dealer`, `forge 1d`, `gather · Mining` or `drop · Zealot`. */
function wayTag(way: Way): string {
  switch (way.method) {
    case 'npcShopsAndTrades':
      return way.record.kind === 'npc'
        ? `buy · ${way.record.seller.displayName}`
        : 'trade';
    case 'forging':
    case 'kat':
      return `${SHORT[way.method]} ${durationText(way.record.durationSeconds)}`;
    case 'gathering':
      return `gather · ${SKILL_NAMES[way.record.skill]}`;
    case 'mobDrops':
    case 'slayers':
    case 'dungeons':
    case 'glaciteMineshafts':
    case 'treeGifts':
    case 'openingContainers':
      return `${SHORT[way.method]} · ${way.record.mob.displayName}`;
    case 'hunting':
    case 'crafting':
    case 'shardFusion':
      return SHORT[way.method];
  }
}

/** A material's first way to obtain it, else its first way to make it. */
const sourceOf = (ways: readonly Way[]) =>
  ways.find((way) => way.branch !== 'make') ?? ways[0];

/**
 * Draws one frame of a state.
 *
 * @param catalog - The item catalog, for names, ways and plans.
 * @param state - The state to draw.
 * @param size - The window's size in columns and lines.
 * @param scroll - How far the screen's list was scrolled; the frame moves it as little
 * as it can to keep the selection in view, and returns where it ended up.
 * @param paint - Draws styles and measures text; the adapter's, or a test's.
 */
export function drawFrame(
  catalog: ItemCatalog,
  state: State,
  size: { readonly width: number; readonly height: number },
  scroll: number,
  paint: Paint,
): Frame {
  const { width, height } = size;
  const view = drawing(catalog, paint);
  let main = scroll;
  let lines: string[];
  const { screen } = state;
  if (screen.kind === 'quest') {
    const drawn = view.quest(
      screen,
      state.flash,
      state.history.length > 0,
      width,
      height,
      main,
    );
    lines = drawn.lines;
    main = drawn.scroll;
  } else if (screen.kind === 'home') {
    lines = view.splash(width, height);
    main = 0;
  } else {
    const drawn = view.page(screen, width, height, main);
    lines = drawn.lines;
    main = drawn.scroll;
  }
  // Every line is filled to the full width on the canvas before an overlay covers part
  // of it, so the line's background carries on past the overlay's right edge.
  lines = lines.slice(0, height).map((line) => view.fill(line, width));
  let waysScroll = 0;
  if (state.palette)
    lines = view.over(
      lines,
      view.palette(state, width, height),
      Math.max(2, Math.floor(height * 0.14)),
      width,
    );
  if (state.ways) {
    const box = view.ways(state.ways.node, width, height, state.ways.scroll);
    waysScroll = box.scroll;
    lines = view.over(lines, box.lines, 2, width);
  }
  return {
    lines,
    scroll: main,
    waysScroll,
  };
}

/** The drawing helpers, bound to a catalog and a Paint. */
function drawing(catalog: ItemCatalog, paint: Paint) {
  const t: Theme = themed(paint);

  // ── Lines ──

  /** Cuts or pads a line to exactly `width` columns. */
  function pad(line: string, width: number): string {
    const cut = paint.truncate(line, width);
    return cut + ' '.repeat(Math.max(0, width - paint.width(cut)));
  }

  /** A line of exactly `width` columns on a surface, the canvas unless given. */
  function fill(
    line: string,
    width: number,
    surface: Surface = colours.canvas,
  ): string {
    return paint.line(line, width, surface);
  }

  /** `left` and `right` on one line of `width`, the left cut first when they collide. */
  function spread(left: string, right: string, width: number): string {
    const room = width - paint.width(right) - 1;
    if (room < 12) return pad(left, width);
    return `${pad(left, room)} ${right}`;
  }

  /** A label followed by a rule to the end of `width`. */
  function rule(label: string, width: number): string {
    return (
      label + t.border('─'.repeat(Math.max(0, width - paint.width(label))))
    );
  }

  /** Text on its own background inside a line on `under`, reopening `under` after it. */
  function band(text: string, bg: Surface, under: Surface): string {
    return paint.line(text, paint.width(text), bg) + paint.background(under);
  }

  /** A key cap for a hint line, such as ` esc `, on a line of `under`. */
  function cap(key: string, under: Surface = colours.canvas): string {
    return t.key(` ${key} `) + paint.background(under);
  }

  /** A hint line: key caps and what they do, as many as fit. */
  function hints(
    pairs: readonly (readonly [string, string])[],
    width: number,
    under: Surface = colours.canvas,
  ): string {
    return pairs.reduce((line, [key, label]) => {
      const next = `${line}${cap(key, under)} ${t.muted(label)}  `;
      return paint.width(next) <= width ? next : line;
    }, ' ');
  }

  /** Draws a box's lines over a frame's, centred, from line `top`. */
  function over(
    base: string[],
    box: readonly string[],
    top: number,
    width: number,
  ): string[] {
    const boxWidth = Math.max(0, ...box.map((line) => paint.width(line)));
    const column = Math.max(0, Math.floor((width - boxWidth) / 2));
    return base.map((line, index) => {
      const boxLine = box[index - top];
      return boxLine === undefined
        ? line
        : paint.overlay(line, boxLine, column, boxWidth, width);
    });
  }

  // ── Names ──

  function rarityOf(id: string): Rarity {
    return catalog.summaryOf(id)?.rarity ?? 'UNKNOWN';
  }

  /** An item's shown name; its id when the catalog lacks it. */
  function nameOf(id: string): string {
    return catalog.summaryOf(id)?.displayName ?? id;
  }

  /** An item's shown name in its rarity's colour, a pet's rarity after it, as its tiers share a name. */
  function named(id: string, bold = false): string {
    const pet = catalog.summaryOf(id)?.category === 'pet';
    return (
      t.rarity(nameOf(id), rarityOf(id), bold) +
      (pet ? t.subtle(` ${rarityOf(id).toLowerCase()}`) : '')
    );
  }

  /** What an item is, for a palette row: `item`, `mob`, `mob · sea creature`, `NPC` … */
  function kindOf(id: string): string {
    const summary = catalog.summaryOf(id);
    if (!summary) return 'item';
    const mob =
      summary.mobKind && summary.mobKind !== 'Monster'
        ? ` · ${summary.mobKind.toLowerCase()}`
        : '';
    return KIND[summary.category] + mob;
  }

  // ── The splash ──

  function header(): string {
    return ` ${t.heading('◆ QUEST LOG')}  ${t.subtle('grind')}`;
  }

  function splash(width: number, height: number): string[] {
    const lines = Array.from({ length: height }, () => '');
    lines[0] = header();
    const steps = [
      ['①', 'Name it', 'any item, ×N for more'],
      ['②', 'Follow the tree', 'every step to raw materials'],
      ['③', 'Tick it off', 'watch coins and steps drain'],
    ] as const;
    const column = Math.floor((width - 4) / 3);
    if (height >= 30) {
      lines[height - 6] =
        `  ${steps.map(([n, title]) => pad(`${t.accent(n)} ${t.title(title)}`, column)).join('')}`;
      lines[height - 5] =
        `  ${steps.map(([, , note]) => pad(`  ${t.muted(note)}`, column)).join('')}`;
    }
    lines[height - 1] = hints(
      [
        ['type', 'search'],
        ['↑↓', 'choose'],
        ['⏎', 'start quest'],
        ['^C', 'quit'],
      ],
      width,
    );
    return lines;
  }

  // ── The quest ──

  /** A tree node's tag: its step's way and coins, a material's first way, or `currency`. */
  function nodeTag(node: Node): string {
    switch (node.kind) {
      case 'step': {
        const spend = Math.round(node.step.coins * node.share);
        return (
          t.muted(wayTag(node.step.way)) +
          (spend > 0 ? t.subtle(' · ') + t.coins(coins(spend)) : '') +
          (node.step.requirement ? t.requirement(' ⚑') : '')
        );
      }
      case 'material': {
        const first = sourceOf(node.ways);
        if (!first) return t.danger('no known way');
        const more = node.ways.length - 1;
        return t.muted(wayTag(first)) + (more > 0 ? t.subtle(` +${more}`) : '');
      }
      case 'currency':
        return t.subtle('currency');
    }
  }

  /** The same tag without colour, for a done row. */
  function plainTag(node: Node): string {
    if (node.kind === 'step') return wayTag(node.step.way);
    if (node.kind === 'currency') return 'currency';
    const first = sourceOf(node.ways);
    return first ? wayTag(first) : '';
  }

  /**
   * What buying `count` of a gathered material instead would cost, at the offer the plan
   * priced: ` · or buy 49.2M`.
   */
  function buyText(node: Node, count: number): string {
    if (node.kind !== 'material' || !node.purchase || count === 0) return '';
    const { offer, runs, coins: total } = node.purchase;
    const price = (total / runs) * Math.ceil(count / offer.outputCount);
    return t.subtle(' · or buy ') + t.coins(coins(price));
  }

  function flashText(flash: Flash | undefined, quest: Quest): string {
    if (!flash) return '';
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
      // The node's input children carry this branch's counts, as the tree shows them.
      const takes = node.children
        .filter((child) => child.kind !== 'currency')
        .map((child) => `${t.text(number(child.count))} ${named(child.item)}`)
        .join(t.subtle(', '));
      return `${named(node.item)} ${t.subtle('takes')} ${takes || t.subtle('nothing')}${node.step.requirement ? `  ${t.requirement(`⚑ ${node.step.requirement}`)}` : ''}`;
    }
    if (node.kind === 'currency')
      return `${named(node.item)} ${t.subtle('a currency cost')}`;
    const ways = node.ways.length;
    return `${named(node.item)} ${t.subtle(`raw material · ${ways} way${ways === 1 ? '' : 's'} to get it`)}${buyText(node, node.count)}${t.subtle(' · ⏎ to see them')}`;
  }

  function quest(
    screen: Extract<Screen, { kind: 'quest' }>,
    flash: Flash | undefined,
    canGoBack: boolean,
    width: number,
    height: number,
    scroll: number,
  ): { lines: string[]; scroll: number } {
    const { quest, done, folded, cursor } = screen;
    const left = remaining(quest, done);
    const total = quest.nodes.length;
    const complete = left.ticked === total;
    const out = [
      header(),
      '',
      `  ${t.coins('★')} ${named(quest.item, true)} ${t.title(`×${number(quest.count)}`)}  ${t.subtle(quest.item)}`,
    ];
    const barWidth = Math.max(10, Math.min(48, width - 40));
    const progress = left.ticked / total;
    const filled = Math.round(progress * barWidth);
    const bar = complete
      ? t.coins('█'.repeat(barWidth))
      : t.success('█'.repeat(filled)) + t.subtle('░'.repeat(barWidth - filled));
    out.push(
      `  ${bar}  ${t.title(`${Math.floor(progress * 100)}%`)}  ${t.muted(`${left.ticked}/${total} objectives`)}`,
    );
    const dot = t.subtle('  ·  ');
    const materialsLeft = left.gather.filter((each) => each.left > 0).length;
    out.push(
      complete
        ? `  ${t.coins('✦')} ${t.title('Quest complete!')} ${t.text('Your')} ${named(quest.item)} ${t.text('is ready.')} ${t.muted('Ctrl+K for the next one.')}`
        : `  ${t.coins('◎')} ${left.coins > 0 ? `${t.coins(coins(left.coins))} ${t.muted('coins left')}` : t.muted('no coins needed')}` +
            `${dot}${t.text('▣')} ${t.title(String(left.steps))} ${t.muted('steps')}` +
            `${dot}${t.text('◇')} ${t.title(String(materialsLeft))} ${t.muted('materials')}` +
            (left.seconds > 0
              ? `${dot}${t.text('◷')} ${t.title(durationText(left.seconds))} ${t.muted('station time')}`
              : ''),
      '',
    );

    // The tree, with a Gather panel beside it on a wide window.
    const side = width >= 110 ? 38 : 0;
    const treeWidth = width - (side > 0 ? side + 1 : 0);
    const view = Math.max(1, height - out.length - 4);
    const rows = visibleRows(quest, folded);
    // A row stays in view above and below the cursor, so the tree reads on.
    const top = windowTop(scroll, cursor, view, rows.length, 1, 1);
    const tree = [
      fill(
        rule(
          t.border('──') +
            t.heading(' Recipe tree ') +
            t.subtle(
              `${rows.length} rows${rows.length > view ? ` · ${top + 1}–${Math.min(rows.length, top + view)}` : ''} `,
            ),
          treeWidth,
        ),
        treeWidth,
      ),
      ...rows.slice(top, top + view).map(({ node, guides }, offset) => {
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
    while (tree.length < view + 1) tree.push(fill('', treeWidth));
    if (side > 0) {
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
              `     ${nodeTag(node)}${buyText(node, rest)}`,
            ],
      );
      const room = view;
      const panel: string[] = [];
      let shown = 0;
      for (const entry of entries) {
        const reserve = shown < entries.length - 1 ? 1 : 0;
        if (panel.length + entry.length > room - reserve) break;
        panel.push(...entry);
        shown++;
      }
      if (shown < entries.length)
        panel.push(t.subtle(`   … ${entries.length - shown} more`));
      if (left.coins > 0 && panel.length + 3 <= room)
        panel.push(
          '',
          ` ${t.coins('◎')} ${t.coins(coins(left.coins))} ${t.muted('coins to spend')}`,
        );
      const sideLines = [
        fill(
          t.heading(' Gather ') +
            t.muted(`${materialsLeft} of ${left.gather.length} left`),
          side,
          colours.inset,
        ),
        ...panel.map((line) => fill(line, side, colours.inset)),
      ];
      out.push(
        ...tree.map(
          (line, index) =>
            line +
            fill(t.border('│'), 1) +
            (sideLines[index] ?? fill('', side, colours.inset)),
        ),
      );
    } else out.push(...tree);

    const row = rows[cursor];
    const strip = flashText(flash, quest) || (row ? rowText(row.node) : '');
    while (out.length < height - 3) out.push('');
    out.push(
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
    );
    return { lines: out, scroll: top };
  }

  // ── Pages ──

  /** A drop's odds: `35%`, `1/2,000` below 1%, or the source's text when it could not be read. */
  function odds(chance: DeepReadonly<DropSource>['chance']): string {
    if (chance.kind === 'raw') return t.subtle(chance.text || '?');
    return chance.percent < 1
      ? t.text(`1/${number(Math.round(100 / chance.percent))}`)
      : t.text(`${Number(chance.percent.toPrecision(3))}%`);
  }

  /** What an offer costs: `1.5M coins`, `8 × Enchanted Ender Pearl` … */
  function cost(offer: DeepReadonly<NpcRecipe>): string {
    return (
      offer.costs
        .map((each) =>
          each.kind === 'coins'
            ? t.coins(`${coins(each.amount)} coins`)
            : `${t.text(`${number(each.count)} ×`)} ${named(each.id)}`,
        )
        .join(t.subtle(', ')) || t.subtle('free')
    );
  }

  /** A page's title, facts and tables, from its screen. */
  function pageOf(
    screen: Exclude<Screen, { kind: 'home' | 'quest' }>,
  ): PageLayout {
    switch (screen.kind) {
      case 'mob': {
        const { mob } = screen;
        const variant = mob.variants[screen.variant];
        const summary = catalog.summaryOf(mob.id);
        const level = variant?.level === undefined ? '' : `Lv ${variant.level}`;
        const drops = variant?.drops ?? [];
        const hunts = variant?.hunts ?? [];
        const dropRows = drops.map((drop): Row => {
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
              odds(drop.chance),
              t.text(count),
              t.muted(notes),
            ],
            detail: `${odds(drop.chance)} ${t.text(count)}${notes ? `  ${t.muted(notes)}` : ''}`,
          };
        });
        const huntRows = hunts.map(({ item, method, note }: Hunt): Row => ({
          cells: [t.text(method), named(item), t.muted(note)],
          detail: `${t.subtle('by')} ${t.text(method)}${note ? `  ${t.muted(note)}` : ''}`,
        }));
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
              mob.about
                ? t.text(mob.about)
                : t.subtle('no description in the data'),
            ],
            ...(mob.types ? [['Type', t.muted(mob.types)] as const] : []),
            ...(mob.health.length > 0
              ? [
                  [
                    'Health',
                    `${t.danger('♡')} ${t.text(mob.health.join(' · '))}`,
                  ] as const,
                ]
              : []),
            ...(variant && variant.needs.length > 0
              ? [['Needs', t.requirement(variant.needs.join(' · '))] as const]
              : []),
          ],
          // A mob only hunted, such as an Axolotl, shows no empty Drops table.
          tables: [
            ...(drops.length > 0 || hunts.length === 0
              ? [
                  {
                    heading: 'Drops',
                    columns: ['Drop', 'Odds', 'Count', 'Notes'],
                    rows: dropRows,
                    empty: 'No drops in the data.',
                  },
                ]
              : []),
            ...(hunts.length > 0
              ? [
                  {
                    heading: 'Hunt',
                    columns: ['Method', 'Shard', 'Notes'],
                    rows: huntRows,
                    empty: '',
                  },
                ]
              : []),
          ],
        };
      }
      case 'npc': {
        const { npc } = screen;
        const unlocks = npc.offers.some((offer) => offer.unlockText);
        return {
          title: `${t.accent('☻')} ${t.rarity(nameOf(npc.id).replace(/\s*\((?:Rift )?NPC\)$/, ''), rarityOf(npc.id), true)}  ${t.muted('NPC')}`,
          id: npc.id,
          tabs: undefined,
          facts: npc.about ? [['About', t.text(npc.about)]] : [],
          tables: [
            {
              heading: 'Sells',
              columns: ['Item', 'Cost', ...(unlocks ? ['Unlock'] : [])],
              rows: npc.offers.map((offer) => ({
                cells: [
                  `${t.text(`${number(offer.outputCount)} ×`)} ${named(offer.output)}`,
                  cost(offer),
                  ...(unlocks
                    ? [offer.unlockText ? t.requirement(offer.unlockText) : '']
                    : []),
                ],
                detail: `${t.subtle('for')} ${cost(offer)}${offer.unlockText ? `  ${t.requirement(`⚑ ${offer.unlockText}`)}` : ''}`,
              })),
              empty: 'Sells nothing in the data.',
            },
          ],
        };
      }
      case 'noWay': {
        const { page } = screen;
        const how = (recipe: DeepReadonly<Recipe>) =>
          recipe.kind === 'npc'
            ? `buy · ${recipe.seller.displayName}`
            : recipe.kind;
        const takes = (recipe: DeepReadonly<Recipe>) =>
          recipe.costs.reduce(
            (sum, each) =>
              sum +
              (each.kind === 'item' && each.id === page.id ? each.count : 0),
            0,
          );
        return {
          title: `${t.coins('★')} ${named(page.id, true)} ${t.title(`×${number(page.count)}`)}  ${t.muted(kindOf(page.id))}`,
          id: page.id,
          tabs: undefined,
          facts: [
            [
              'Ways',
              t.warning('No known way to get this item in the data yet.'),
            ],
          ],
          tables: [
            {
              heading: 'Used in',
              columns: ['Item', 'How', 'Takes'],
              rows: page.uses.map((recipe) => ({
                cells: [
                  named(recipe.output),
                  t.muted(how(recipe)),
                  t.text(`${number(takes(recipe))}×`),
                ],
                detail: `${t.subtle('takes')} ${t.text(number(takes(recipe)))} ${named(page.id)} ${t.subtle(`· ${how(recipe)}`)}`,
              })),
              empty: 'Not used in any recipe either.',
            },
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

  function page(
    screen: Exclude<Screen, { kind: 'home' | 'quest' }>,
    width: number,
    height: number,
    scroll: number,
  ): { lines: string[]; scroll: number } {
    const layout = pageOf(screen);
    const out = [
      header(),
      '',
      spread(`  ${layout.title}`, `${t.subtle(layout.id)} `, width),
    ];
    if (layout.tabs) {
      const { labels, index } = layout.tabs;
      const tabs = labels.map((label, at) =>
        at === index
          ? band(` ${t.accent(label)} `, colours.selection, colours.canvas)
          : t.muted(` ${label} `),
      );
      out.push(`  ${t.subtle('‹')}${tabs.join(t.subtle('·'))}${t.subtle('›')}`);
    }
    const labelWidth = Math.max(
      0,
      ...layout.facts.map(([label]) => label.length),
    );
    const facts = layout.facts.flatMap(([label, text]) =>
      paint
        .wrap(text, Math.max(10, width - labelWidth - 6))
        .map(
          (part, index) =>
            `  ${t.muted((index === 0 ? label : '').padEnd(labelWidth))}  ${part}`,
        ),
    );
    const room = Math.max(2, height - 15);
    out.push(
      ...(facts.length > room
        ? [
            ...facts.slice(0, room - 1),
            `  ${' '.repeat(labelWidth)}  ${t.subtle('…')}`,
          ]
        : facts),
      '',
    );

    // The tables scroll as one list; a table's rows start below its rule and column titles.
    const view = Math.max(1, height - out.length - 3);
    const body: string[] = [];
    let cursorLine = 0;
    let first = 0;
    for (const [index, table] of layout.tables.entries()) {
      if (index > 0) body.push('');
      if (screen.cursor >= first && screen.cursor < first + table.rows.length)
        cursorLine = body.length + 2 + screen.cursor - first;
      body.push(...tableLines(table, width, first, screen.cursor));
      first += table.rows.length;
    }
    // Two lines above the cursor stay in view, so a table's first row shows its titles.
    const top = windowTop(scroll, cursorLine, view, body.length, 2, 0);
    out.push(...body.slice(top, top + view));
    while (out.length < height - 3) out.push('');
    const rows = layout.tables.flatMap((table) => table.rows);
    const row = rows[screen.cursor];
    const item = pageItems(screen)[screen.cursor];
    out.push(
      t.border('─'.repeat(width)),
      row && item ? `  ${named(item)} ${row.detail}` : '',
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
    );
    return { lines: out, scroll: top };
  }

  // ── Overlays ──

  /** The palette's lines, on the overlay surface. */
  function paletteBox(state: State, width: number, height: number): string[] {
    const open = state.palette;
    if (!open) return [];
    const boxWidth = Math.min(76, width - 4);
    const inner = boxWidth - 2;
    const on = colours.overlay;
    const edge = (text: string) =>
      fill(t.border('│') + pad(text, inner) + t.border('│'), boxWidth, on);
    const line = (left: string, right: string) =>
      fill(t.border(left + '─'.repeat(inner) + right), boxWidth, on);
    const { query, count } = parseQuery(open.text);
    const typed = open.text
      ? t.title(open.text) + band(' ', colours.accent, on)
      : band(' ', colours.accent, on) +
        t.subtle('What do you want to make?   try "terminator x2"');
    const lines = [
      fill(
        t.border('╭─') +
          t.coins(' ★ ') +
          t.title('New quest ') +
          t.border('─'.repeat(Math.max(0, inner - 14)) + '╮'),
        boxWidth,
        on,
      ),
      edge(''),
      edge(`  ${t.accent('⌕')}  ${typed}`),
      edge(''),
      line('├', '┤'),
    ];
    const room = Math.max(3, Math.min(9, height - 12));
    const { entries, selected } = open;
    if (!query.trim())
      lines.push(
        edge(
          `  ${t.subtle(state.recent.length > 0 ? 'Recent and popular quests' : 'Popular quests')}`,
        ),
      );
    if (entries.length === 0)
      lines.push(
        edge(
          `  ${t.muted('Nothing matches')} ${t.text(`"${query}"`)}${t.muted('. Try fewer letters.')}`,
        ),
      );
    // Each row's name, kind and rarity, so rows that share a name and kind tell themselves apart.
    const looks = entries.map((entry) => {
      const id = entryId(entry);
      return {
        label:
          entry.kind === 'item'
            ? nameOf(id)
            : (entry.members[0]?.family.base ?? ''),
        kind: kindOf(id),
        rarity: rarityOf(id),
      };
    });
    const firstShown = Math.max(
      0,
      Math.min(selected - room + 1, entries.length - room),
    );
    entries.slice(firstShown, firstShown + room).forEach((entry, offset) => {
      const index = firstShown + offset;
      const isSelected = index === selected;
      const id = entryId(entry);
      const look = looks[index];
      const twins = looks.filter(
        (each) =>
          each !== look &&
          each.label === look?.label &&
          each.kind === look.kind,
      );
      let twin = '';
      if (twins.length > 0 && entry.kind === 'item')
        twin = twins.some((each) => each.rarity === look?.rarity)
          ? `  ${t.subtle(id)}`
          : `  ${t.muted(rarityOf(id).toLowerCase())}`;
      const name =
        entry.kind === 'item'
          ? named(id) +
            twin +
            (isSelected && !twin.includes(id) ? `  ${t.subtle(id)}` : '')
          : familyText(entry, look?.label ?? '', isSelected);
      const noWay =
        entry.kind === 'item' && look?.kind === 'item' && hasNoWay(catalog, id);
      const kind =
        (entry.kind === 'item' && entry.recent !== undefined && entry.recent > 1
          ? t.subtle(`×${entry.recent} `)
          : '') +
        (noWay ? t.subtle('no way · ') : '') +
        t.muted(look?.kind ?? '');
      const text = spread(
        ` ${isSelected ? t.accent('▸') : ' '} ${name}`,
        `${isSelected && count > 1 ? t.accent(`×${count}  `) : ''}${kind} `,
        inner,
      );
      lines.push(
        fill(
          t.border('│') +
            (isSelected ? band(text, colours.selection, on) : text) +
            t.border('│'),
          boxWidth,
          on,
        ),
      );
    });
    if (entries.length > room)
      lines.push(
        edge(`   ${t.subtle(`${selected + 1} of ${entries.length}`)}`),
      );
    const chosen = entries[selected];
    const category = chosen
      ? catalog.summaryOf(entryId(chosen))?.category
      : undefined;
    const enter =
      category === 'mob'
        ? 'open mob'
        : category === 'npc'
          ? 'open NPC'
          : count > 1
            ? `start quest ×${count}`
            : 'start quest';
    lines.push(
      line('├', '┤'),
      edge(
        hints(
          [
            ['⏎', enter],
            ['↑↓', 'choose'],
            chosen?.kind === 'family' ? ['←→', 'variant'] : ['×N', 'more'],
            ...(state.screen.kind === 'home' ? [] : [['esc', 'back'] as const]),
          ],
          inner,
          on,
        ),
      ),
      line('╰', '╯'),
    );
    return lines;
  }

  /** A family row: its name, its variant range, and the variant ←/→ has picked. */
  function familyText(
    entry: Extract<Entry, { kind: 'family' }>,
    label: string,
    isSelected: boolean,
  ): string {
    type Member = (typeof entry.members)[number];
    const word = (member: Member) =>
      member.family.kind === 'pet'
        ? member.rarity.toLowerCase()
        : member.family.kind === 'book'
          ? member.family.level
          : (/ ([IVXLCDM]+)$/.exec(member.displayName)?.[1] ??
            String(member.family.order));
    const first = entry.members[0];
    const last = entry.members.at(-1);
    const picked = entry.members[entry.selected];
    const range =
      first && last
        ? `${word(first)}${first.family.kind === 'pet' ? ' → ' : '–'}${word(last)}`
        : '';
    let pick = '';
    if (picked && isSelected)
      pick = `   ${t.accent('◂')} ${t.title(word(picked))} ${t.accent('▸')}`;
    else if (picked && entry.selected > 0) pick = `   ${t.muted(word(picked))}`;
    return `${t.rarity(label, picked?.rarity ?? 'UNKNOWN')}  ${t.subtle(range)}${pick}`;
  }

  /** The ways overlay's lines, on the overlay surface: an item's ways and what uses it. */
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
  return { fill, over, splash, quest, page, palette: paletteBox, ways };
}

/** One row of a page's table: its cells, and a fuller line for the strip below. */
type Row = { readonly cells: readonly string[]; readonly detail: string };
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
  readonly facts: readonly (readonly [label: string, text: string])[];
  readonly tables: readonly Table[];
};
