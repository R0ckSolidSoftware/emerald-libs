import { dropOddsKind } from '@r0cksolid/emerald-core';
import type {
  DropSource,
  FusionOption,
  Hunt,
  ObtainGroup,
  Recipe,
  Safari,
  ShardPair,
  Skill,
  Way,
  XpSkill,
} from '@r0cksolid/emerald-core';
import { placed, textNamer } from './namer.ts';
import type { Name, NameLookups, Namer } from './namer.ts';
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
  critterSafari: 'Critter Safari',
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
/** How each skill is named, as the game names its collections and skill XP. */
export const SKILL_NAMES: Readonly<Record<Skill | XpSkill, string>> = {
  FARMING: 'Farming',
  MINING: 'Mining',
  COMBAT: 'Combat',
  FORAGING: 'Foraging',
  FISHING: 'Fishing',
  RIFT: 'Rift',
  ALCHEMY: 'Alchemy',
};
const GROUP_NAMES: Readonly<Record<ObtainGroup, string>> = {
  activities: 'Activities',
  buy: 'Buy',
  openAndBreakDown: 'Open and break down',
};

/**
 * A count or amount with thousands separators, such as `1,024`. A price can be a fraction,
 * such as `4.5`; 15 digits show it whole without the noise of adding fractions up.
 */
export const number = (value: number) =>
  value.toLocaleString(
    'en',
    Number.isInteger(value) ? {} : { maximumSignificantDigits: 15 },
  );

/** The noun for an amount: plural unless the amount prints as one, such as `steps`. */
export const nounFor = (amount: number, noun: string) =>
  number(amount) === '1' ? noun : `${noun}s`;

/** An amount and its {@link nounFor}, such as `19 steps`. */
export const plural = (amount: number, noun: string) =>
  `${number(amount)} ${nounFor(amount, noun)}`;

/** How way lines name things: an item, and an NPC offer's seller where it stands. */
export type WayNamer = Pick<Namer, 'named' | 'seller'>;

/**
 * How way text styles its secondary notes and its tags. The commands pass the terminal's
 * (`style.ts`); the interactive view passes its theme's, so its text is drawn by its Paint.
 */
export type WayStyles = {
  readonly dim: (text: string) => string;
  readonly tag: (text: string) => string;
};

/**
 * A recipe's item costs by item, summed across grid slots, then coins, such as `2 × Diamond,
 * 500 coins`, or `free` without any. An incomplete recipe's costs are partial, so it is
 * never `free`.
 */
function costsText(
  { costs, completeness }: Pick<Recipe, 'costs' | 'completeness'>,
  name: Name,
): string {
  if (costs.length === 0 && completeness.status === 'complete') {
    return 'free';
  }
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
    ...(coins > 0 ? [plural(coins, 'coin')] : []),
  ].join(', ');
}

/** A station's time, such as `1d 2h` or `30m`. */
export function durationText(seconds: number): string {
  const parts = (
    [
      [Math.floor(seconds / 86_400), 'd'],
      [Math.floor(seconds / 3600) % 24, 'h'],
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
  if (chance.kind === 'raw') {
    return chance.text;
  }
  if (chance.kind === 'unknown' || dropOddsKind(drop) === 'unknown') {
    return 'odds unknown';
  }
  return `${chance.percent}%`;
}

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
 * Land)`, `Charm` `Fly`. A line in no set wording is `Other`, whole.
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
    case 'other':
      return { method: 'Other', note: hunt.text };
  }
}

/**
 * A Critter Safari way's method and what else it says: `Critter Capsule` `Flitter · Cavern
 * Biome`, `Floor Drop` `Icy Biome`. A line naming only the Safari says nothing more.
 */
function safariParts(safari: Safari): { method: string; note: string } {
  switch (safari.kind) {
    case 'capsule':
      return {
        method: 'Critter Capsule',
        note: `${safari.critter} · ${safari.biome} Biome`,
      };
    case 'hideAndSeek':
      return {
        method: 'Hide and Seek',
        note: `${safari.critter} · ${safari.biome} Biome`,
      };
    case 'floorDrop':
      return { method: 'Floor Drop', note: `${safari.biome} Biome` };
    case 'unstated':
      return { method: 'Critter Safari', note: '' };
  }
}

/** A recipe's notes for after its costs: what it makes beyond one, and what it needs. */
function recipeNotes(
  recipe: Pick<Recipe, 'outputCount' | 'unlockText' | 'completeness'>,
  styles: WayStyles,
): string[] {
  return [
    ...(recipe.outputCount > 1 ? [`makes ${recipe.outputCount}`] : []),
    ...(recipe.unlockText ? [recipe.unlockText] : []),
    ...(recipe.completeness.status === 'incomplete' ? ['incomplete'] : []),
  ].map((note) => styles.dim(note));
}

/** One slot of a shard fusion: its amount and shard, such as `5 × Fly Shard`. */
const slot = (amount: number, id: string, name: Name) =>
  `${number(amount)} × ${name(id)}`;

/** A way as text lines: what it takes, then its tags on the first line. */
function wayLines(
  way: Way,
  styles: WayStyles,
  names: WayNamer,
): readonly string[] {
  const name = names.named;
  switch (way.evidence) {
    case 'listed':
      return [way.record.name];
    case 'collection':
      return [`${SKILL_NAMES[way.record.skill]} collection`];
    case 'block': {
      const { name: block, breakingPower } = way.record;
      return [
        `Mine ${block} · ${styles.dim(`Breaking Power ${breakingPower}`)}`,
      ];
    }
    case 'skillAction':
      return [
        `Break ${name(way.record.item)} · ${styles.dim(SKILL_NAMES[way.record.skill])}`,
      ];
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
    case 'safari': {
      const { method, note } = safariParts(way.record);
      return [[method, note].filter(Boolean).join(' · ')];
    }
    case 'recipe': {
      const { record } = way;
      const from =
        record.kind === 'npc'
          ? `${names.seller(record.seller)}: `
          : record.kind === 'trade'
            ? 'Trade: '
            : '';
      const duration =
        record.kind === 'forge' || record.kind === 'kat'
          ? durationText(record.durationSeconds)
          : '';
      const parts = [
        costsText(record, name),
        duration,
        ...recipeNotes(record, styles),
      ];
      return [`${from}${parts.filter(Boolean).join(' · ')}`];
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

/**
 * What one way is got from, as a player would go to it: the mob of a drop, the skill of a
 * collection or of a block that is broken, the block that is mined, the seller of an NPC offer, the inputs of any other
 * recipe, the mob of a hunt, else its method or its whole line, the critter of a Critter
 * Safari way, else its biome or the Safari, the pairs of a fusion and
 * the name of a listed source. It is built from the record, never from {@link wayLines}'
 * text, so no level or island comes with it. Empty when the way names nothing, such as a
 * fusion known only by its menu lines.
 *
 * @param way - The way.
 * @param name - How an input or a fusion's shard is named.
 */
export function waySource(way: Way, name: Name): string {
  switch (way.evidence) {
    case 'drop':
      return way.record.mob.displayName;
    case 'collection':
    case 'skillAction':
      return SKILL_NAMES[way.record.skill];
    case 'block':
      return way.record.name;
    case 'listed':
      return way.record.name;
    case 'hunt': {
      const { hunt, mob } = way.record;
      if (mob) {
        return mob.displayName;
      }
      return hunt.kind === 'other' ? hunt.text : huntParts(hunt).method;
    }
    case 'safari': {
      const { record } = way;
      switch (record.kind) {
        case 'capsule':
        case 'hideAndSeek':
          return record.critter;
        case 'floorDrop':
          return `${record.biome} Biome`;
        case 'unstated':
          return 'Critter Safari';
      }
    }
    case 'recipe': {
      const { record } = way;
      if (record.kind === 'npc') {
        return record.seller.displayName;
      }
      const inputs = [
        ...new Set(
          record.costs.flatMap((cost) => ('id' in cost ? [cost.id] : [])),
        ),
      ];
      return inputs.length > 0 ? `from ${inputs.map(name).join(' + ')}` : '';
    }
    case 'fusion': {
      const { idOrigins, chameleonOrigins } = way.record;
      return [...idOrigins, ...chameleonOrigins]
        .map(([origin, partner]) => `${name(origin.id)} + ${name(partner.id)}`)
        .join(', ');
    }
  }
}

/**
 * A material's first way to obtain it, else its first way to make it. `itemWays` answers
 * in taxonomy order, Obtain before Make, so this is its first way.
 */
export const firstWay = (ways: readonly Way[]) =>
  ways.find((way) => way.branch !== 'make') ?? ways[0];

/** The name a listed source goes by; a way with other evidence has none. */
function listedNameOf(way: Way): string | null {
  switch (way.evidence) {
    case 'listed':
      return way.record.name;
    case 'recipe':
    case 'drop':
    case 'collection':
    case 'block':
    case 'skillAction':
    case 'hunt':
    case 'safari':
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
 * lines and pairs continue on the lines below it. A way that reads exactly like another in
 * its section, such as one offer from two NPCs of one name, is printed once. Callers lay
 * the sections out.
 *
 * @param ways - The ways, in taxonomy order, as `itemWays` answers them.
 * @param styles - How notes and tags are styled.
 * @param names - How items and an NPC offer's seller are named; see {@link WayNamer}.
 */
export function waySections(
  ways: readonly Way[],
  styles: WayStyles,
  names: WayNamer,
): readonly { heading: string; lines: string[] }[] {
  const sections: { heading: string; lines: string[] }[] = [];
  // The ways the last section prints, as text.
  let printed = new Set<string>();
  for (const way of ways) {
    const group = way.branch === 'make' ? 'Make' : GROUP_NAMES[way.group];
    const heading = `${group} › ${METHOD_NAMES[way.method]}`;
    let section = sections.at(-1);
    if (section?.heading !== heading) {
      section = { heading, lines: [] };
      sections.push(section);
      printed = new Set();
    }
    const [first = '', ...rest] = wayLines(way, styles, names);
    const lines = [`${first}${tagsText(way, styles)}`, ...rest];
    const text = lines.join('\n');
    if (printed.has(text)) {
      continue;
    }
    printed.add(text);
    section.lines.push(...lines);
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
  name: Name,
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
 * Prints an item's ways as text: its title, its shown name then its id, then each of its
 * {@link waySections} after a blank line, items named as {@link textNamer} names them.
 * Colour comes from {@link style}, so it shows only in a terminal.
 *
 * @param id - The item's id.
 * @param ways - Its ways, as the ways query answers them.
 * @param catalog - Where names come from, and where an NPC offer's seller is.
 */
export function formatWays(
  id: string,
  ways: readonly Way[],
  catalog: NameLookups,
): string {
  const namer = textNamer(catalog);
  const sections = waySections(ways, style, namer);
  return [
    namer.titled(id),
    ...(sections.length === 0 ? ['', NO_WAY] : []),
    ...sections.flatMap(({ heading, lines }) => [
      '',
      style.heading(heading),
      ...lines.map((line) => `  ${line}`),
    ]),
  ].join('\n');
}
