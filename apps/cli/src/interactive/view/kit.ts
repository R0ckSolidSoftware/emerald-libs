// What every surface of the view draws with: line helpers, item names (the shared namer's)
// and way tags, bound to a catalog and a Paint.
import { priceFor } from '@r0cksolid/emerald-core';
import type {
  ItemCatalog,
  ItemCategory,
  ListedWay,
  Way,
} from '@r0cksolid/emerald-core';
import { durationText, number, waySource } from '../../format-ways.ts';
import { namerOf } from '../../namer.ts';
import type { Name } from '../../namer.ts';
import type { Row } from '../quest.ts';
import { colours, themed } from '../theme.ts';
import type { Paint, Surface, Theme } from '../theme.ts';

/** Coins as players write them: `4.5`, `850`, `1.2k`, `49.2M`, `1.5B`. */
export function coins(value: number): string {
  if (value < 1000) {
    return number(value);
  }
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

/** The keys a hint line names while a number field is open. */
export const FIELD_HINTS = [
  ['⏎', 'save'],
  ['esc', 'cancel'],
] as const;

/** A way in a word or two, as a checklist row's tag. A listed source's tag is its name. */
const SHORT: Readonly<Record<Exclude<Way, ListedWay>['method'], string>> = {
  gathering: 'gather',
  mobDrops: 'drop',
  slayers: 'slayer',
  dungeons: 'dungeon',
  kuudra: 'kuudra',
  glaciteMineshafts: 'mineshaft',
  treeGifts: 'tree gift',
  hunting: 'hunt',
  critterSafari: 'safari',
  npcShopsAndTrades: 'buy',
  openingContainers: 'open',
  crafting: 'craft',
  forging: 'forge',
  kat: 'kat',
  shardFusion: 'fuse',
  anvil: 'anvil',
  brewing: 'brew',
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
 * A way's tag: a listed source's name, else the way in a word or two, then what it is got
 * from as {@link waySource} says, such as `buy · Pearl Dealer`, `gather · Mining`, `drop ·
 * Zealot` or `hunt · Lasso`. A recipe made at a station says how long it takes instead, such
 * as `forge 1d`, and a craft, Anvil combination, brew, trade or fusion says only that.
 *
 * @param way - The way.
 * @param name - How {@link waySource} names an item.
 */
export function wayTag(way: Way, name: Name): string {
  if (way.evidence === 'listed') {
    return way.record.name;
  }
  if (way.evidence === 'fusion') {
    return SHORT[way.method];
  }
  if (way.evidence === 'recipe') {
    const { record } = way;
    if (record.kind === 'trade') {
      return 'trade';
    }
    if (
      record.kind === 'craft' ||
      record.kind === 'anvil' ||
      record.kind === 'brew'
    ) {
      return SHORT[way.method];
    }
    if (record.kind !== 'npc') {
      return `${SHORT[way.method]} ${durationText(record.durationSeconds)}`;
    }
  }
  return `${SHORT[way.method]} · ${waySource(way, name)}`;
}

/**
 * The drawing helpers every surface shares, bound to a catalog and a Paint, and to a
 * warning for every screen's title line, when there is one.
 */
export function kitOf(catalog: ItemCatalog, paint: Paint, warning?: string) {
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
    if (room < 12 || (yields === 'right' && paint.width(left) > room)) {
      return pad(left, width);
    }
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

  /** Text being typed, such as the palette's query, then the cursor, on a line of `under`. */
  const input = (text: string, under: Surface): string =>
    (text && t.title(text)) + band(' ', colours.accent, under);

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

  // Names in their rarity's colour, with what tells them apart subtle.
  const namer = namerOf(catalog, { name: t.rarity, aside: t.subtle });
  // The same names without styles, for text that takes one style whole.
  const { named: plainName } = namerOf(catalog, {
    name: (text) => text,
    aside: (text) => text,
  });

  /** What an item is, for a palette row: `item`, `mob`, `mob · sea creature`, `NPC` … */
  function kindOf(id: string): string {
    const summary = catalog.summaryOf(id);
    if (!summary) {
      return 'item';
    }
    // Monster, the commonest kind, goes unsaid.
    const mob =
      summary.mobKind && summary.mobKind !== 'Monster'
        ? ` · ${summary.mobKind.toLowerCase()}`
        : '';
    return KIND[summary.category] + mob;
  }

  /** The title line every screen starts with, and the warning. */
  function header(): string {
    const title = ` ${t.heading('◆ QUEST LOG')}  ${t.subtle('emerald')}`;
    return warning ? `${title}  ${t.warning(`⚠ ${warning}`)}` : title;
  }

  /**
   * What buying `count` of a collected material instead would cost, at the offer the plan
   * priced: ` · or buy 49.2M`.
   */
  function buyText(row: Row, count: number): string {
    if (row.kind !== 'material' || !row.purchase || count === 0) {
      return '';
    }
    const { coins: price } = priceFor(row.purchase, count);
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
    input,
    hints,
    over,
    ...namer,
    plainName,
    kindOf,
    header,
    buyText,
  };
}

/** The shared helpers, as {@link kitOf} binds them. */
export type Kit = ReturnType<typeof kitOf>;
