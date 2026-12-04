import {
  dropOddsKind,
  type Cost,
  type CraftCost,
  type DropSource,
  type FusionOption,
  type Hunt,
  type Item,
  type ItemCatalog,
  type ObtainGroup,
  type Recipe,
  type ShardPair,
  type Skill,
  type TradeCost,
  type Way,
} from '@r0cksolid/emerald-core';
import * as style from './style.ts';

/** How each place in the taxonomy is named. A new method fails to compile until it has one. */
export const METHOD_NAMES: Readonly<Record<Way['method'], string>> = {
  mobDrops: 'Mob drops',
  slayers: 'Slayers',
  dungeons: 'Dungeons',
  kuudra: 'Kuudra',
  crystalNucleus: 'Crystal Nucleus',
  glaciteMineshafts: 'Glacite Mineshafts',
  fossilExcavator: 'Fossil Excavator',
  gathering: 'Gathering',
  treeGifts: 'Tree gifts',
  hunting: 'Hunting',
  gardenVisitors: 'Garden visitors',
  experimentationTable: 'Experimentation table',
  contests: 'Contests',
  miningEvents: 'Mining events',
  bazaarAndAuctionHouse: 'Bazaar and Auction House',
  npcShopsAndTrades: 'NPC shops and trades',
  darkAuction: 'Dark Auction',
  openingContainers: 'Opening containers',
  crafting: 'Crafting',
  forging: 'Forging',
  kat: 'Kat',
  shardFusion: 'Shard fusion',
  enchantmentTable: 'Enchantment Table',
};
/** How each skill is named, as the game names its collections. */
export const SKILL_NAMES: Readonly<Record<Skill, string>> = {
  FARMING: 'Farming',
  MINING: 'Mining',
  COMBAT: 'Combat',
  FORAGING: 'Foraging',
  FISHING: 'Fishing',
  RIFT: 'Rift',
};
const GROUP_NAMES: Readonly<Record<ObtainGroup, string>> = {
  activities: 'Activities',
  buy: 'Buy',
  openAndBreakDown: 'Open and break down',
};

/** A count or amount with thousands separators, such as `1,024`. */
export const number = (value: number) => value.toLocaleString('en');

/** How an item is named in way lines: its id by default, as the headless commands print. */
type Namer = (id: string) => string;

/** Where way lines look up the island of an NPC offer's seller. */
export type Places = Pick<ItemCatalog, 'npcOf'>;

/**
 * How way text styles its secondary notes and its tags. The commands pass the terminal's
 * (`style.ts`); the interactive view passes its theme's, so its text is drawn by its Paint.
 */
export type WayStyles = {
  readonly dim: (text: string) => string;
  readonly tag: (text: string) => string;
};

/** Item costs by id, summed across grid slots, then coins, such as `2 × DIAMOND, 500 coins`. */
function costsText(
  costs: readonly (Cost | CraftCost | TradeCost)[],
  name: Namer,
): string {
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
        ? `${number(count)} × ${name(id)}`
        : `${number(count)}–${number(maxCount)} × ${name(id)}`,
    ),
    ...(coins > 0 ? [`${number(coins)} coins`] : []),
  ].join(', ');
}

/** A station's time, such as `1d 2h` or `30m`. */
export function durationText(seconds: number): string {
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
 * A drop's chance: `2.83%`, the source's own text when the importer couldn't read it, or
 * `odds unknown` when it has none or {@link dropOddsKind} says the percentage isn't the odds.
 */
function chanceText(drop: DropSource): string {
  const { chance } = drop;
  if (chance.kind === 'raw') return chance.text.trim() || 'odds unknown';
  if (dropOddsKind(drop) === 'unknown') return 'odds unknown';
  return `${chance.percent}%`;
}

/**
 * A way's mob or seller, then its island when the data has one, such as `Sanger · Torrhus
 * Canyon`; with none, the name alone.
 */
const placed = (name: string, island: string | undefined) =>
  island === undefined ? name : `${name} · ${island}`;

/**
 * A drop's mob as way lines name it: its name, then its level when the data has one, then
 * its island as {@link placed} adds it, such as `Blaze Lv 25 · Crimson Isle`. Two mobs can
 * share a name, and the level tells them apart.
 */
const mobText = (mob: DropSource['mob']) =>
  placed(
    mob.level === undefined
      ? mob.displayName
      : `${mob.displayName} Lv ${mob.level}`,
    mob.island,
  );

/**
 * One drop: the mob as {@link mobText} names it, its odds, how many it drops and its notes,
 * such as `Bonzo: 2.83%, ×1 · Found in: Obsidian Chest · Chest Price: 1,250,000 coins`. The
 * notes matter: a chest's odds are per chest roll, not per kill.
 */
function dropText(drop: DropSource, styles: WayStyles): string {
  const { mob, qualifier, minCount, maxCount, notes } = drop;
  const percent = chanceText(drop);
  const odds = qualifier ? `${percent} ${qualifier}` : percent;
  const count =
    minCount === maxCount ? `×${maxCount}` : `×${minCount}–${maxCount}`;
  return [`${mobText(mob)}: ${odds}, ${count}`, ...notes.map(styles.dim)].join(
    ' · ',
  );
}

/**
 * A hunting method's name and what else it says: `Lasso`, `Hunting Trap` in `Galatea (On
 * Land)`, `Charm` `Fly`, `Salts` `kill Bal`. A line in no set wording is `Other`, whole.
 */
export function huntParts(hunt: Hunt): { method: string; note: string } {
  switch (hunt.kind) {
    case 'catch':
      return { method: hunt.tool, note: '' };
    case 'trap':
      return {
        method: 'Hunting Trap',
        note: hunt.condition ? `${hunt.place} (${hunt.condition})` : hunt.place,
      };
    case 'charm':
      return { method: 'Charm', note: hunt.mobs };
    case 'salts':
      return { method: 'Salts', note: `kill ${hunt.mobs}` };
    case 'other':
      return { method: 'Other', note: hunt.text };
  }
}

/** A recipe's notes after its costs: what it makes beyond one, and what it needs. */
function recipeNotes(
  recipe: Pick<Recipe, 'outputCount' | 'unlockText' | 'completeness'>,
  styles: WayStyles,
): string {
  return [
    ...(recipe.outputCount > 1 ? [`makes ${recipe.outputCount}`] : []),
    ...(recipe.unlockText ? [recipe.unlockText] : []),
    ...(recipe.completeness.status === 'incomplete' ? ['incomplete'] : []),
  ]
    .map((note) => ` · ${styles.dim(note)}`)
    .join('');
}

/** One slot of a shard fusion: its amount and shard, such as `5 × Fly Shard`. */
const slot = (amount: number, id: string, name: Namer) =>
  `${number(amount)} × ${name(id)}`;

/** A way as text lines: what it takes, then its tags on the first line. */
function wayLines(
  way: Way,
  styles: WayStyles,
  places: Places,
  name: Namer,
): readonly string[] {
  switch (way.evidence) {
    case 'listed':
      return [way.record.name];
    case 'collection':
      return [`${SKILL_NAMES[way.record.skill]} collection`];
    case 'drop':
      return [dropText(way.record, styles)];
    case 'hunt': {
      // A method a mob's drop table names leads with the mob, as a drop does.
      const { hunt, mob } = way.record;
      const { method, note } = huntParts(hunt);
      const text =
        hunt.kind === 'other'
          ? hunt.text
          : [method, note].filter(Boolean).join(' · ');
      return [mob ? `${mobText(mob)}: ${text}` : text];
    }
    case 'recipe': {
      const { record } = way;
      const from =
        record.kind === 'npc'
          ? `${placed(record.seller.displayName, places.npcOf(record.seller.id)?.island)}: `
          : record.kind === 'trade'
            ? 'Trade: '
            : '';
      const duration =
        record.kind === 'forge' || record.kind === 'kat'
          ? ` · ${durationText(record.durationSeconds)}`
          : '';
      return [
        `${from}${costsText(record.costs, name)}${duration}${recipeNotes(record, styles)}`,
      ];
    }
    case 'fusion': {
      const pair = ([origin, partner]: ShardPair) =>
        `${slot(origin.amount, origin.id, name)} + ${slot(partner.amount, partner.id, name)}`;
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

/** The name a listed source goes by; a way with other evidence has none. */
function listedNameOf(way: Way): string | null {
  switch (way.evidence) {
    case 'listed':
      return way.record.name;
    case 'recipe':
    case 'drop':
    case 'collection':
    case 'hunt':
    case 'fusion':
      return null;
  }
}

/**
 * A way's tags, such as ` [upgrade] [during Bingo]`. A listed source named for the event
 * that gates it already says so, so that event isn't printed again.
 */
export function tagsText(way: Way, styles: WayStyles): string {
  const listedName = listedNameOf(way);
  return way.tags
    .map((tag) => {
      switch (tag.kind) {
        case 'upgrade':
          return ` ${styles.tag('[upgrade]')}`;
        case 'when':
          return tag.event === listedName
            ? ''
            : ` ${styles.tag(`[during ${tag.event}]`)}`;
        case 'mayorPerk':
          return ` ${styles.tag(`[needs ${tag.perk}]`)}`;
      }
    })
    .join('');
}

/**
 * Sorts ways into sections, one per method that has ways, each headed such as
 * `Buy › NPC shops and trades`. Each way starts on its own line, with its tags; a fusion's
 * lines and pairs continue on the lines below it. Callers lay the sections out.
 *
 * @param ways - The ways, in taxonomy order, as `itemWays` answers them.
 * @param styles - How notes and tags are styled.
 * @param places - Where an NPC offer's seller is, for the island after its name.
 * @param name - How an item is named; by default its id, which `emerald ways` takes.
 */
export function waySections(
  ways: readonly Way[],
  styles: WayStyles,
  places: Places,
  name: Namer = (id) => id,
): readonly { heading: string; lines: string[] }[] {
  const sections: { heading: string; lines: string[] }[] = [];
  for (const way of ways) {
    const group = way.branch === 'make' ? 'Make' : GROUP_NAMES[way.group];
    const heading = `${group} › ${METHOD_NAMES[way.method]}`;
    let section = sections.at(-1);
    if (section?.heading !== heading) {
      section = { heading, lines: [] };
      sections.push(section);
    }
    const [first = '', ...rest] = wayLines(way, styles, places, name);
    section.lines.push(`${first}${tagsText(way, styles)}`, ...rest);
  }
  return sections;
}

/** A count that may be fractional, to one decimal, such as `27.5` or `3.3`. */
const oneDecimal = (value: number) =>
  value.toLocaleString('en', { maximumFractionDigits: 1 });

/**
 * A shard's fusion options, one line each, cheapest first: each slot's amount and shard,
 * what a run gives, and the shards one output costs by tier, chance first, then paid,
 * then guaranteed, such as `5 × Fly Shard + 5 × Earthworm Shard → 2 · each costs 5
 * guaranteed shards`. The planned option ends `· planned`.
 */
export function fusionOptionLines(
  options: readonly FusionOption[],
  name: Namer = (id) => id,
): string[] {
  return options.map(({ inputs, outputCount, cost, planned }) => {
    const pair = inputs
      .map(({ id, amount }) => slot(amount, id, name))
      .join(' + ');
    const costs = [
      ...(cost.chance > 0 ? [`${oneDecimal(cost.chance)} chance`] : []),
      ...(cost.paid > 0 ? [`${oneDecimal(cost.paid)} paid`] : []),
      ...(cost.guaranteed > 0
        ? [`${oneDecimal(cost.guaranteed)} guaranteed`]
        : []),
    ].join(' + ');
    const mark = planned ? ' · planned' : '';
    return `${pair} → ${number(outputCount)} · each costs ${costs} shards${mark}`;
  });
}

/** The line that stands in for an item's ways when it has none. */
export const NO_WAY = 'No known way to get it.';

/**
 * Prints an item's ways as text: its title, then each of its {@link waySections} after a
 * blank line. Items are named by id, so one can be passed straight to `emerald ways`.
 * Colour comes from {@link style}, so it shows only in a terminal.
 *
 * @param item - The item, for the title line.
 * @param ways - Its ways, as the ways query answers them.
 * @param places - Where an NPC offer's seller is, as {@link waySections} takes it.
 */
export function formatWays(
  item: Pick<Item, 'id' | 'displayName'>,
  ways: readonly Way[],
  places: Places,
): string {
  const sections = waySections(ways, style, places);
  return [
    style.title(`${item.id}  ${item.displayName}`),
    ...(sections.length === 0 ? ['', NO_WAY] : []),
    ...sections.flatMap(({ heading, lines }) => [
      '',
      style.heading(heading),
      ...lines.map((line) => `  ${line}`),
    ]),
  ].join('\n');
}
