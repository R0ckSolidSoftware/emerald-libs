import {
  listWays,
  type Cost,
  type CraftCost,
  type DropSource,
  type Item,
  type ItemWays,
  type ObtainGroup,
  type Recipe,
  type ShardPair,
  type TradeCost,
  type Way,
} from '@grind/core';
import * as style from './style.ts';

/** How each place in the taxonomy is named. A new method fails to compile until it has one. */
const METHOD_NAMES: Readonly<Record<Way['method'], string>> = {
  mobDrops: 'Mob drops',
  slayers: 'Slayers',
  dungeons: 'Dungeons',
  glaciteMineshafts: 'Glacite Mineshafts',
  gathering: 'Gathering',
  hunting: 'Hunting',
  npcShopsAndTrades: 'NPC shops and trades',
  openingContainers: 'Opening containers',
  crafting: 'Crafting',
  forging: 'Forging',
  kat: 'Kat',
  shardFusion: 'Shard fusion',
};
const GROUP_NAMES: Readonly<Record<ObtainGroup, string>> = {
  activities: 'Activities',
  buy: 'Buy',
  openAndBreakDown: 'Open and break down',
};

const number = (value: number) => value.toLocaleString('en');

/** Item costs by id, summed across grid slots, then coins, such as `2 × DIAMOND, 500 coins`. */
function costsText(costs: readonly (Cost | CraftCost | TradeCost)[]): string {
  const items = new Map<string, { count: number; maxCount: number }>();
  let coins = 0;
  for (const cost of costs) {
    if (cost.kind === 'coins') {
      coins += cost.amount;
      continue;
    }
    const sum = items.get(cost.id) ?? { count: 0, maxCount: 0 };
    const maxCount = 'maxCount' in cost ? cost.maxCount : undefined;
    items.set(cost.id, {
      count: sum.count + cost.count,
      maxCount: sum.maxCount + (maxCount ?? cost.count),
    });
  }
  return [
    ...[...items].map(([id, { count, maxCount }]) =>
      count === maxCount
        ? `${number(count)} × ${id}`
        : `${number(count)}–${number(maxCount)} × ${id}`,
    ),
    ...(coins > 0 ? [`${number(coins)} coins`] : []),
  ].join(', ');
}

/** A station's time, such as `1d 2h` or `30m`. */
function durationText(seconds: number): string {
  const parts = (
    [
      [Math.floor(seconds / 86_400), 'd'],
      [Math.floor(seconds / 3_600) % 24, 'h'],
      [Math.floor(seconds / 60) % 60, 'm'],
      [seconds % 60, 's'],
    ] as const
  ).flatMap(([amount, unit]) => (amount ? [`${amount}${unit}`] : []));
  return parts.length > 0 ? parts.join(' ') : 'instant';
}

/**
 * One drop: the mob, its odds, how many it drops and its notes, such as
 * `Bonzo: 2.83%, ×1 · Found in: Obsidian Chest · Chest Price: 1,250,000 coins`. The notes
 * matter: a chest's odds are per chest roll, not per kill.
 */
function dropText({
  mob,
  chance,
  qualifier,
  minCount,
  maxCount,
  notes,
}: DropSource): string {
  const percent =
    chance.kind === 'parsed'
      ? `${chance.percent}%`
      : chance.text.trim() || 'odds unknown';
  const odds = qualifier ? `${percent} ${qualifier}` : percent;
  const count =
    minCount === maxCount ? `×${maxCount}` : `×${minCount}–${maxCount}`;
  return [
    `${mob.displayName}: ${odds}, ${count}`,
    ...notes.map(style.dim),
  ].join(' · ');
}

/** A recipe's notes after its costs: what it makes beyond one, and what it needs. */
function recipeNotes(
  recipe: Pick<Recipe, 'outputCount' | 'unlockText' | 'completeness'>,
): string {
  return [
    ...(recipe.outputCount > 1 ? [`makes ${recipe.outputCount}`] : []),
    ...(recipe.unlockText ? [recipe.unlockText] : []),
    ...(recipe.completeness.status === 'incomplete' ? ['incomplete'] : []),
  ]
    .map((note) => ` · ${style.dim(note)}`)
    .join('');
}

/** A way as text lines: what it takes, then its tags on the first line. */
function wayLines(way: Way): readonly string[] {
  switch (way.method) {
    case 'mobDrops':
    case 'slayers':
    case 'dungeons':
    case 'glaciteMineshafts':
    case 'gathering':
    case 'openingContainers':
      return [dropText(way.record)];
    case 'hunting':
      return way.record.huntingLines;
    case 'npcShopsAndTrades': {
      const { record } = way;
      const from = record.kind === 'npc' ? record.seller.displayName : 'Trade';
      return [`${from}: ${costsText(record.costs)}${recipeNotes(record)}`];
    }
    case 'crafting':
      return [`${costsText(way.record.costs)}${recipeNotes(way.record)}`];
    case 'forging':
    case 'kat':
      return [
        `${costsText(way.record.costs)} · ${durationText(way.record.durationSeconds)}${recipeNotes(way.record)}`,
      ];
    case 'shardFusion': {
      const pair = ([origin, partner]: ShardPair) =>
        `${origin.amount} × ${origin.id} + ${partner.amount} × ${partner.id}`;
      return [
        ...way.record.fusingLines,
        ...way.record.idOrigins.map((each) => `ID fusion: ${pair(each)}`),
        ...way.record.chameleonOrigins.map(
          (each) => `Chameleon fusion: ${pair(each)}`,
        ),
      ];
    }
  }
}

/** A way's tags, such as ` [upgrade] [during Bingo]`. */
function tagsText(tags: Way['tags']): string {
  return tags
    .map((tag) => {
      switch (tag.kind) {
        case 'upgrade':
          return ` ${style.tag('[upgrade]')}`;
        case 'when':
          return ` ${style.tag(`[during ${tag.event}]`)}`;
        case 'mayorPerk':
          return ` ${style.tag(`[needs ${tag.perk}]`)}`;
      }
    })
    .join('');
}

/**
 * Prints an item's ways as text: each Obtain group's methods and each Make station that
 * has ways, under a heading such as `Buy › NPC shops and trades`. Each way starts on its
 * own line, with its tags; hunting lines and fusion pairs continue below it. Items are
 * named by id, so one can be passed straight to `grind ways`. Colour comes from
 * {@link style}, so it shows only in a terminal.
 *
 * @param item - The item, for the title line.
 * @param ways - Its ways, as the ways query answers them.
 */
export function formatWays(
  item: Pick<Item, 'id' | 'displayName'>,
  ways: ItemWays,
): string {
  const lines = [style.title(`${item.id}  ${item.displayName}`)];
  const all = listWays(ways);
  if (all.length === 0)
    return [...lines, '', 'No known way to get it.'].join('\n');
  let heading = '';
  for (const way of all) {
    const group = way.branch === 'make' ? 'Make' : GROUP_NAMES[way.group];
    const next = `${group} › ${METHOD_NAMES[way.method]}`;
    if (next !== heading) lines.push('', style.heading(next));
    heading = next;
    const [first = '', ...rest] = wayLines(way);
    lines.push(
      `  ${first}${tagsText(way.tags)}`,
      ...rest.map((line) => `  ${line}`),
    );
  }
  return lines.join('\n');
}
