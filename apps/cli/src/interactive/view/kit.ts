// What every surface of the view draws with: line helpers, item names and way tags, bound
// to a catalog and a Paint.
import {
  priceFor,
  type ItemCatalog,
  type ItemCategory,
  type ListedWay,
  type Rarity,
  type Way,
} from '@r0cksolid/emerald-core';
import { durationText, huntParts, SKILL_NAMES } from '../../format-ways.ts';
import type { Node } from '../quest.ts';
import {
  colours,
  themed,
  type Paint,
  type Surface,
  type Theme,
} from '../theme.ts';

/** Coins as players write them: `850`, `1.2k`, `49.2M`, `1.5B`. */
export function coins(value: number): string {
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
export const windowTop = (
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

/**
 * Splits `rows` between a head, a foot and the body between them. A screen builds its head
 * and foot first, sizes its body to `bodyRows`, then `join`s them: the head, the body
 * padded with blank lines to `bodyRows`, then the foot. A body longer than `bodyRows` is
 * kept whole, pushing the foot down for the frame to count as dropped. A region nests: a
 * body can be split again with its own head and foot.
 */
export function region(
  rows: number,
  head: readonly string[],
  foot: readonly string[],
) {
  const bodyRows = Math.max(0, rows - head.length - foot.length);
  return {
    bodyRows,
    join: (body: readonly string[]): string[] => [
      ...head,
      ...body,
      ...Array.from({ length: bodyRows - body.length }, () => ''),
      ...foot,
    ],
  };
}

/** A way in a word or two, as a tree row's tag. A listed source's tag is its name. */
const SHORT: Readonly<Record<Exclude<Way, ListedWay>['method'], string>> = {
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

/**
 * A way's tag, such as `buy · Pearl Dealer`, `forge 1d`, `gather · Mining`, `drop · Zealot`,
 * `hunt · Lasso` or `Catacombs`.
 */
export function wayTag(way: Way): string {
  switch (way.evidence) {
    case 'listed':
      return way.record.name;
    case 'recipe': {
      const { record } = way;
      if (record.kind === 'npc') return `buy · ${record.seller.displayName}`;
      if (record.kind === 'trade') return 'trade';
      if (record.kind === 'craft') return SHORT[way.method];
      return `${SHORT[way.method]} ${durationText(record.durationSeconds)}`;
    }
    case 'collection':
      return `gather · ${SKILL_NAMES[way.record.skill]}`;
    case 'drop':
      return `${SHORT[way.method]} · ${way.record.mob.displayName}`;
    case 'hunt':
      return way.record.hunt.kind === 'other'
        ? SHORT.hunting
        : `${SHORT.hunting} · ${huntParts(way.record.hunt).method}`;
    case 'fusion':
      return SHORT[way.method];
  }
}

/** A material's first way to obtain it, else its first way to make it. */
export const sourceOf = (ways: readonly Way[]) =>
  ways.find((way) => way.branch !== 'make') ?? ways[0];

/** The drawing helpers every surface shares, bound to a catalog and a Paint. */
export function kitOf(catalog: ItemCatalog, paint: Paint) {
  const t: Theme = themed(paint);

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

  /**
   * `left` and `right` on one line of `width`. When they collide, the side `yields` names
   * gives way: a yielding left is cut, a yielding right is dropped whole. Either way the
   * right is dropped when it would leave the left under 12 columns.
   */
  function spread(
    left: string,
    right: string,
    width: number,
    yields: 'left' | 'right' = 'left',
  ): string {
    const room = width - paint.width(right) - 1;
    if (room < 12 || (yields === 'right' && paint.width(left) > room))
      return pad(left, width);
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

  /**
   * Draws a box's lines over a frame's, centred, from line `top`. The frame keeps its
   * length, so box lines past its last are dropped, and `dropped` counts them.
   */
  function over(
    base: readonly string[],
    box: readonly string[],
    top: number,
    width: number,
  ): { lines: string[]; dropped: number } {
    const boxWidth = Math.max(0, ...box.map((line) => paint.width(line)));
    const column = Math.max(0, Math.floor((width - boxWidth) / 2));
    const lines = base.map((line, index) => {
      const boxLine = box[index - top];
      return boxLine === undefined
        ? line
        : paint.overlay(line, boxLine, column, boxWidth, width);
    });
    return { lines, dropped: Math.max(0, top + box.length - base.length) };
  }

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

  /** The title line every screen starts with. */
  function header(): string {
    return ` ${t.heading('◆ QUEST LOG')}  ${t.subtle('emerald')}`;
  }

  /**
   * What buying `count` of a collection material instead would cost, at the offer the plan
   * priced: ` · or buy 49.2M`.
   */
  function buyText(node: Node, count: number): string {
    if (node.kind !== 'material' || !node.purchase || count === 0) return '';
    const { coins: price } = priceFor(node.purchase, count);
    return t.subtle(' · or buy ') + t.coins(coins(price));
  }

  return {
    catalog,
    paint,
    t,
    pad,
    fill,
    spread,
    rule,
    band,
    hints,
    over,
    rarityOf,
    nameOf,
    named,
    kindOf,
    header,
    buyText,
  };
}

/** The shared helpers, as {@link kitOf} binds them. */
export type Kit = ReturnType<typeof kitOf>;
