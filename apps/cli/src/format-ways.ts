import { dropOddsKind, givesItem, toRoman } from '@r0cksolid/emerald-core';
import type {
  DropSource,
  FusionOption,
  Hunt,
  ObtainGroup,
  Recipe,
  Safari,
  ShardPair,
  ShardRecipe,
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
  anvil: 'Anvil',
  brewing: 'Brewing',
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
 * such as `4.5`; 15 digits show it whole without the noise of adding fractions up. A whole
 * number is grouped here, since starting up Intl would be a tenth of a short command's time.
 */
export const number = (value: number) =>
  Number.isSafeInteger(value)
    ? String(value).replaceAll(/\B(?=(?:\d{3})+$)/g, ',')
    : value.toLocaleString(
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
export type WayNamer = Pick<Namer, 'nameOf' | 'named' | 'seller'>;

/**
 * How way text styles its secondary notes and its tags. The commands pass the terminal's
 * (`style.ts`); the interactive view passes its theme's, so its text is drawn by its Paint.
 */
export type WayStyles = {
  readonly dim: (text: string) => string;
  readonly tag: (text: string) => string;
};

/**
 * Something a line names that has a screen of its own: an item, an NPC, or a mob with the
 * drop table the line is about.
 */
export type Target = { readonly id: string; readonly table?: string };

/** A line of way text, and what it names, in the order it names it. */
export type Line = {
  readonly text: string;
  readonly targets: readonly Target[];
};

/** A line that names nothing with a screen of its own. */
const plainLine = (text: string): Line => ({ text, targets: [] });

/** Who a name in prose can be: a source can be a seller too, but only mobs are hunted. */
export type Among = readonly ('mob' | 'npc')[];

/**
 * What finds the things a line names in prose alone, such as the seller `Rusty`, whose way
 * holds no id. A caller that reads only the text needs none.
 */
export type ProseLookups = {
  /** The item's Special recipe, for the shards its menu lines name. */
  readonly special: ShardRecipe | undefined;
  /**
   * The one mob, or mob or NPC, that goes by a name, a mob's drop table's name included;
   * undefined for none, or several.
   */
  readonly whoIs: (name: string, among: Among) => Target | undefined;
};

/**
 * A recipe's item costs by item, summed across grid slots, then coins, such as `2 × Diamond,
 * 500 coins`, or `free` without any, and each item once. An incomplete recipe's costs are
 * partial, so it is never `free`.
 */
function costsLine(
  { costs, completeness }: Pick<Recipe, 'costs' | 'completeness'>,
  name: Name,
): Line {
  if (costs.length === 0 && completeness.status === 'complete') {
    return plainLine('free');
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
  return {
    text: [
      ...[...items].map(([id, { count, maxCount }]) =>
        count === maxCount
          ? `${number(count)} × ${name(id)}`
          : `${number(count)}–${number(maxCount)} × ${name(id)}`,
      ),
      ...(coins > 0 ? [plural(coins, 'coin')] : []),
    ].join(', '),
    targets: [...items.keys()].map((id) => ({ id })),
  };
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

const mobTarget = (mob: DropSource['mob']): Target => ({
  id: mob.itemId,
  table: mob.id,
});

/** A fusion pair as a line: what `kind` of fusion it is, then its two shards. */
const pairLine = (
  kind: string,
  [origin, partner]: ShardPair,
  name: Name,
): Line => ({
  text: `${kind}: ${slot(origin.amount, origin.id, name)} + ${slot(partner.amount, partner.id, name)}`,
  targets: [{ id: origin.id }, { id: partner.id }],
});

/** The shards a menu line of this Special recipe names, in the line's order. */
function shardsIn(
  line: string,
  recipe: ShardRecipe | undefined,
  { nameOf }: WayNamer,
): readonly Target[] {
  const named = (recipe?.inputs ?? [])
    .flatMap(({ tokens }) => tokens)
    .flatMap((token) =>
      token.kind === 'shard'
        ? // A list of shards says the word once, such as `Firefox and Firefly Shards`.
          [{ id: token.id, name: nameOf(token.id).replace(/ Shard$/, '') }]
        : [],
    )
    .toSorted((a, b) => b.name.length - a.name.length);
  // Each name found is blanked out, longest first, so Moray Eel is not read as Eel too.
  let rest = line;
  return named
    .map(({ id, name }) => {
      const at = rest.indexOf(name);
      rest = rest.replace(name, ' '.repeat(name.length));
      return { id, at };
    })
    .filter(({ at }) => at >= 0)
    .toSorted((a, b) => a.at - b.at)
    .map(({ id }) => ({ id }));
}

/** Who a phrase names, one or a list, such as `Chillblade and Chillshot` or `A, B, or C`. */
const whoIn = (
  phrase: string,
  among: Among,
  lookups: ProseLookups | undefined,
): readonly Target[] =>
  phrase
    .split(/,? (?:and|or) |, /)
    .flatMap((name) => lookups?.whoIs(name, among) ?? []);

type ChestWay = Extract<Way, { evidence: 'chest' }>;

/** Where a reward chest is opened, such as `Master Mode Floor VII`, or Kuudra's `Infernal`. */
function chestPlace(row: ChestWay['record']): string {
  switch (row.kind) {
    case 'dungeon':
      return `${row.masterMode ? 'Master Mode ' : ''}Floor ${toRoman(row.floor)}`;
    case 'kuudra':
      return row.tier;
  }
}

/**
 * An item's chest loot at one place as one line, since an item can be in every chest of
 * every floor: each chest with how often it holds the item, what opening it then costs and
 * what else decides it, such as `Floor VII: Bedrock 4.4179% (6,000,000 coins), Obsidian
 * 0.6494% (6,000,000 coins)`. A chest that holds the item several ways lists them, as in
 * `Bedrock 100% ×100 / about 2.1`. The line leads to the key a Kuudra chest takes.
 */
function chestLine(
  place: string,
  rows: readonly ChestWay['record'][],
  styles: WayStyles,
  name: Name,
): Line {
  const chests: { chest: string; about: string; odds: string[] }[] = [];
  const targets = new Map<string, Target>();
  for (const row of rows) {
    const { chest, minCount, maxCount, percent, costs, note } = row;
    const cost = costsLine(
      { costs, completeness: { status: 'complete' } },
      name,
    );
    cost.targets.forEach((target) => targets.set(target.id, target));
    const notes = [
      ...(note ? [note] : []),
      ...(row.kind === 'kuudra' && row.unconfirmed ? ['not confirmed'] : []),
    ];
    const about = styles.dim(`(${[cost.text, ...notes].join('; ')})`);
    const count =
      minCount === maxCount
        ? number(maxCount)
        : `${number(minCount)}–${number(maxCount)}`;
    // A row rolled several times a chest has an average over 100%.
    const chance =
      percent > 100 ? `about ${oneDecimal(percent / 100)}` : `${percent}%`;
    const odds = maxCount > 1 ? `${chance} ×${count}` : chance;
    const same = chests.find(
      (each) => each.chest === chest && each.about === about,
    );
    if (same) {
      same.odds.push(odds);
    } else {
      chests.push({ chest, about, odds: [odds] });
    }
  }
  const texts = chests.map(
    ({ chest, odds, about }) => `${chest} ${odds.join(' / ')} ${about}`,
  );
  return {
    text: `${place}: ${texts.join(', ')}`,
    targets: [...targets.values()],
  };
}

/** A way as lines: what it takes, the first line without its tags. */
function wayLines(
  way: Exclude<Way, ChestWay>,
  styles: WayStyles,
  names: WayNamer,
  lookups: ProseLookups | undefined,
): readonly Line[] {
  const name = names.named;
  switch (way.evidence) {
    case 'listed':
      return [
        {
          text: givesItem(way)
            ? way.record.name
            : `${way.record.name} · ${styles.dim('on gear, not as a book')}`,
          targets: whoIn(way.record.name, ['mob', 'npc'], lookups),
        },
      ];
    case 'collection':
      return [plainLine(`${SKILL_NAMES[way.record.skill]} collection`)];
    case 'block': {
      const { name: block, breakingPower } = way.record;
      return [
        plainLine(
          `Mine ${block} · ${styles.dim(`Breaking Power ${breakingPower}`)}`,
        ),
      ];
    }
    case 'skillAction':
      return [
        {
          text: `Break ${name(way.record.item)} · ${styles.dim(SKILL_NAMES[way.record.skill])}`,
          targets: [{ id: way.record.item }],
        },
      ];
    case 'drop':
      return [
        {
          text: dropText(way.record, styles),
          targets: [mobTarget(way.record.mob)],
        },
      ];
    case 'hunt': {
      // A method a mob's drop table names leads with the mob, as a drop does.
      const { hunt, mob } = way.record;
      const { method, note } = huntParts(hunt);
      const text =
        hunt.kind === 'other'
          ? hunt.text
          : [method, note].filter(Boolean).join(' · ');
      return [
        mob
          ? { text: `${mobText(mob)}: ${text}`, targets: [mobTarget(mob)] }
          : {
              text,
              targets:
                hunt.kind === 'charm' ? whoIn(hunt.mobs, ['mob'], lookups) : [],
            },
      ];
    }
    case 'safari': {
      const { method, note } = safariParts(way.record);
      return [plainLine([method, note].filter(Boolean).join(' · '))];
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
      const costs = costsLine(record, name);
      const parts = [costs.text, duration, ...recipeNotes(record, styles)];
      return [
        {
          text: `${from}${parts.filter(Boolean).join(' · ')}`,
          targets: [
            ...(record.kind === 'npc' ? [{ id: record.seller.id }] : []),
            ...costs.targets,
          ],
        },
      ];
    }
    case 'fusion':
      return [
        ...way.record.fusingLines.map((text) => ({
          text,
          targets: shardsIn(text, lookups?.special, names),
        })),
        ...way.record.idOrigins.map((pair) =>
          pairLine('ID fusion', pair, name),
        ),
        ...way.record.chameleonOrigins.map((pair) =>
          pairLine('Chameleon fusion', pair, name),
        ),
      ];
  }
}

/**
 * What one way is got from, as a player would go to it: the mob of a drop, the floor or
 * the Kuudra tier of a reward chest, the skill of a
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
    case 'chest':
      return chestPlace(way.record);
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
    case 'chest':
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

const unstyled: WayStyles = { dim: (text) => text, tag: (text) => text };

/**
 * Sorts ways into sections, one per method that has ways, each headed such as
 * `Buy › NPC shops and trades`. Each way starts on its own line, with its tags; a fusion's
 * lines and pairs continue on the lines below it, and the reward chests of one place share
 * a line (see {@link chestLine}), placed by the best of them. A way that reads exactly like another in
 * its section, such as one offer from two NPCs of one name, is printed once, and leads to
 * what the first of them names. Styles don't tell two ways apart, so callers that style
 * them differently get the same lines. Callers lay the sections out.
 *
 * @param ways - The ways, in taxonomy order, as `itemWays` answers them.
 * @param styles - How notes and tags are styled.
 * @param names - How items and an NPC offer's seller are named; see {@link WayNamer}.
 * @param lookups - What finds the things a line names in prose alone.
 */
export function waySections(
  ways: readonly Way[],
  styles: WayStyles,
  names: WayNamer,
  lookups?: ProseLookups,
): readonly { readonly heading: string; readonly lines: readonly Line[] }[] {
  const sections: { heading: string; lines: Line[] }[] = [];
  const ids: WayNamer = { ...names, named: (id) => id };
  // What a way reads as, whoever styles it: its lines without styles, items named by id.
  const textOf = (way: Exclude<Way, ChestWay>) =>
    wayLines(way, unstyled, ids, undefined)
      .map((line) => line.text)
      .join('\n') + tagsText(way, unstyled);
  // What the ways the last section prints read as.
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
    if (way.evidence === 'chest') {
      const place = chestPlace(way.record);
      if (!printed.has(place)) {
        printed.add(place);
        const rows = ways.flatMap((each) =>
          each.evidence === 'chest' && chestPlace(each.record) === place
            ? [each.record]
            : [],
        );
        section.lines.push(chestLine(place, rows, styles, names.named));
      }
      continue;
    }
    const text = textOf(way);
    if (printed.has(text)) {
      continue;
    }
    printed.add(text);
    const [first = plainLine(''), ...rest] = wayLines(
      way,
      styles,
      names,
      lookups,
    );
    section.lines.push(
      { ...first, text: `${first.text}${tagsText(way, styles)}` },
      ...rest,
    );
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
): Line[] {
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
    return {
      text: `${pair} → ${number(outputCount)} · each costs ${costs} shards${mark}`,
      targets: inputs.map(({ id }) => ({ id })),
    };
  });
}

/** The line above an item's ways when none gives it (see `givesItem`). */
export const NO_WAY = 'No known way to get it.';

/**
 * Prints an item's ways as text: its title, its shown name then its id, then {@link NO_WAY}
 * when no way gives it, and each of its {@link waySections} after a blank line, items named
 * as {@link textNamer} names them. Colour comes from {@link style}, so it shows only in a
 * terminal.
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
    ...(ways.some(givesItem) ? [] : ['', NO_WAY]),
    ...sections.flatMap(({ heading, lines }) => [
      '',
      style.heading(heading),
      ...lines.map(({ text }) => `  ${text}`),
    ]),
  ].join('\n');
}
