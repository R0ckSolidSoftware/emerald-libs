// A mob's health, which only the wiki states: NEU's mob files have none. The wiki's pages
// store what their mob templates say in two tables, and this joins those to NEU's variants.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import { Value } from 'typebox/value';
import { fromRoman } from '@r0cksolid/emerald-core';
import type {
  CoverageEntry,
  Item,
  Meta,
  MobHealth,
  MobVariant,
} from '@r0cksolid/emerald-core';
import { misfit } from './checked.ts';
import { fetchBytes } from './minecraft/download.ts';
import type { FetchBytes } from './minecraft/download.ts';
import { newestRevision, pageTitleOf, readTable } from './wiki.ts';

/** The fields of a `{{Mob Variants}}` tier the importer reads. */
const VariantSchema = Type.Object({
  /** Its own name, where the page's tiers have several, in wikitext. */
  name: Type.Optional(Type.String()),
  /** The game's id, which starts with `MASTER_` for a Master Mode tier. */
  id: Type.Optional(Type.String()),
  level: Type.String(),
  slayer_tier: Type.Optional(Type.String()),
  spawn_location: Type.Optional(Type.String()),
  stats: Type.Object({ health: Type.Optional(Type.String()) }),
});

/** The JSON of a `mob_variants` row: one `{{Mob Variants}}`, a mob's tiers by number. */
const VariantsSchema = Type.Object({
  name: Type.String(),
  variants: Type.Record(Type.String(), VariantSchema),
});

const VariantRowsSchema = Type.Array(
  Type.Object({ page_name: Type.String(), json: Type.String() }),
);

/** A `mob_stats` row: one mob's infobox, whose level and health can be ranges. */
const StatRowsSchema = Type.Array(
  Type.Object({
    page_name: Type.String(),
    mob: Type.String(),
    levels: Type.Optional(Type.String()),
    stats_json: Type.Optional(Type.String()),
  }),
);
/** The JSON of a row's `stats_json`. The wiki writes a mob without stats as a list. */
const StatsSchema = Type.Union([
  Type.Object({ health: Type.Optional(Type.String()) }),
  Type.Tuple([]),
]);

/** The wiki's two tables of mobs, as served, with the pin of what was served. */
export type MobTables = {
  readonly pin: Meta['wiki']['mobs'];
  /** Rows of `mob_variants`: a mob's tiers, each with its own health. */
  readonly variants: readonly unknown[];
  /** Rows of `mob_stats`: a mob's infobox, for a page without such tiers. */
  readonly stats: readonly unknown[];
};

/**
 * Reads the wiki's two tables of mobs. Its newest revision is read first, so the tables
 * hold at least every edit up to that one.
 */
export async function fetchMobTables(
  read: FetchBytes = fetchBytes,
): Promise<MobTables> {
  const revision = await newestRevision(read);
  const variants = await readTable(read, 'mob_variants', ['page_name', 'json']);
  const stats = await readTable(read, 'mob_stats', [
    'page_name',
    'mob',
    'levels',
    'stats_json',
  ]);
  return {
    pin: {
      newestRevision: revision,
      fetchedAt: new Date().toISOString(),
      variantsSha1: variants.sha1,
      statsSha1: stats.sha1,
    },
    variants: variants.rows,
    stats: stats.rows,
  };
}

/** The floors of the Catacombs, from the Entrance. */
const FLOORS = [0, 1, 2, 3, 4, 5, 6, 7];

/** Where in the Catacombs a tier is met. */
type Place = Required<Pick<MobHealth, 'floor'>> & { readonly master: boolean };

/** One health the wiki states, with what tells whose it is. */
type Tier = {
  readonly page: string;
  readonly name: string;
  /** `undefined` when the wiki gives none, or several in one. */
  readonly level: number | undefined;
  readonly slayerTier?: number;
  /** Empty when the wiki names no floor, or its link and the link's label disagree. */
  readonly places: readonly Place[];
  /** `undefined` for none, and for a wording the importer does not know. */
  readonly health: Pick<MobHealth, 'min' | 'max' | 'hits'> | undefined;
  /** The wiki's own words for it, for the skipped list. */
  readonly text: string;
};

const numberOf = (text: string) => Number(text.replaceAll(',', ''));

/** Reads `13,000`, `1,000-6,499` or `5 Hits`. */
function healthOf(text: string): Tier['health'] {
  const { min, max, hits } =
    /^(?<min>\d[\d,]*)(?:\s*[-–]\s*(?<max>\d[\d,]*))?(?<hits> Hits)?$/.exec(
      text.trim(),
    )?.groups ?? {};
  return min === undefined
    ? undefined
    : {
        min: numberOf(min),
        max: numberOf(max ?? min),
        ...(hits && { hits: true }),
      };
}

/** The level a text states, unless it states several. A footnote's marker can follow it. */
function levelOf(text: string): number | undefined {
  const level = /^\d[\d,]*(?![\d,]|\s*[-–])/.exec(text)?.[0];
  return level === undefined ? undefined : numberOf(level);
}

/** The floor a link's target or label names, zero for the Entrance. */
function floorOf(text: string): number | undefined {
  return /\bEntrance$/.test(text)
    ? 0
    : fromRoman(/\bFloor ([IV]+)$/.exec(text)?.[1] ?? '');
}

/**
 * The floors a tier's `spawn_location` links to, such as
 * `[[The Catacombs - Floor V|The Master Mode Catacombs - Floor V]]`. An editor can copy a
 * link and change only its label, and then neither floor can be trusted.
 */
function placesOf(location: string, id: string): readonly Place[] {
  const master = id.startsWith('MASTER_') || /\bMaster\b/.test(location);
  const floors = [...location.matchAll(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g)]
    .filter(([, target = '']) => target.startsWith('The Catacombs - '))
    .map(([, target = '', label = target]) =>
      floorOf(target) === floorOf(label) ? floorOf(target) : undefined,
    );
  return floors.flatMap((floor) =>
    floor === undefined || floors.includes(undefined)
      ? []
      : [{ floor, master }],
  );
}

/** Checks parsed wiki data, or throws naming what does not fit. */
function checked<Shape extends Parameters<typeof misfit>[0]>(
  shape: Shape,
  value: unknown,
  label: string,
): Static<Shape> {
  if (!Value.Check(shape, value)) {
    throw new Error(misfit(shape, value, label));
  }
  return value;
}

/** Groups tiers by the title of their page. */
function byPage(tiers: readonly Tier[]): Map<string, Tier[]> {
  const pages = new Map<string, Tier[]>();
  for (const tier of tiers) {
    pages.set(tier.page, [...(pages.get(tier.page) ?? []), tier]);
  }
  return pages;
}

/**
 * The tiers of each page: those of its `{{Mob Variants}}`, or, on a page without any, its
 * infoboxes, one tier each.
 */
function tiersByPage({
  variants,
  stats,
}: MobTables): ReadonlyMap<string, readonly Tier[]> {
  const tiers = checked(
    VariantRowsSchema,
    variants,
    "The wiki's mob variants",
  ).flatMap(({ page_name: page, json }) => {
    const mob = checked(
      VariantsSchema,
      JSON.parse(json),
      `The mob variants of the wiki page ${page}`,
    );
    return Object.values(mob.variants).map((tier): Tier => {
      const text = tier.stats.health ?? '';
      return {
        page,
        name: tier.name ?? mob.name,
        level: levelOf(tier.level),
        ...(tier.slayer_tier && { slayerTier: Number(tier.slayer_tier) }),
        places: placesOf(tier.spawn_location ?? '', tier.id ?? ''),
        health: healthOf(text),
        text,
      };
    });
  });
  const infoboxes = checked(StatRowsSchema, stats, "The wiki's mob stats").map(
    ({ page_name: page, mob, levels = '', stats_json = '{}' }): Tier => {
      const infobox = checked(
        StatsSchema,
        JSON.parse(stats_json),
        `The mob stats of the wiki page ${page}`,
      );
      const text = ('health' in infobox && infobox.health) || '';
      return {
        page,
        name: mob,
        level: levelOf(levels),
        places: [],
        health: healthOf(text),
        text,
      };
    },
  );
  return new Map([...byPage(infoboxes), ...byPage(tiers)]);
}

/** A name without the tags some of the wiki's are coloured with. */
const withoutTags = (name: string) => name.replaceAll(/<[^>]*>/g, '');

const MASTER_MODE = / \(Master Mode\)$/;

/** A name's words in a fixed order: `Lost Adventurer (Holy)` is `Holy Lost Adventurer`. */
const wordsOf = (name: string) =>
  (
    withoutTags(name.replace(MASTER_MODE, ''))
      .toLowerCase()
      .match(/[a-z0-9']+/g) ?? []
  ).toSorted();

/** The tiers that stand for a variant, or why none does. */
type Join =
  | { readonly tiers: readonly Tier[]; readonly health: readonly MobHealth[] }
  | { readonly problem: string };

/** Joins tiers that all state one health, such as three dragons of one level. */
function oneHealth(tiers: readonly Tier[], none: string): Join {
  const [first, ...others] = tiers;
  if (!first) {
    return { problem: none };
  }
  if (!first.health || others.some(({ text }) => text !== first.text)) {
    return {
      problem: `the page gives ${tiers.map(({ text }) => text || 'no health').join(' and ')} for it`,
    };
  }
  return { tiers, health: [first.health] };
}

/**
 * Joins a dungeon mob's tiers by floor, each floor once per mode, with the span of the
 * tiers met on it.
 *
 * @remarks
 * Two tiers that each name one floor, the same one, are left out: a mob has one such tier
 * per floor, so the page has a floor wrong, and it does not say which. So is a tier
 * counted in hits, which has no span with another's health.
 */
function byFloor(tiers: readonly Tier[]): Join {
  const only = ({ places }: Tier) =>
    places.length === 1 ? JSON.stringify(places[0]) : undefined;
  const placed = tiers.filter(
    (tier) =>
      tier.health &&
      !tier.health.hits &&
      tier.places.length > 0 &&
      (only(tier) === undefined ||
        tiers.filter((other) => only(other) === only(tier)).length === 1),
  );
  const health = [false, true].flatMap((master) =>
    FLOORS.flatMap((floor): MobHealth[] => {
      const met = placed.flatMap((tier) =>
        tier.health &&
        tier.places.some(
          (place) => place.floor === floor && place.master === master,
        )
          ? [tier.health]
          : [],
      );
      return met.length === 0
        ? []
        : [
            {
              min: Math.min(...met.map(({ min }) => min)),
              max: Math.max(...met.map(({ max }) => max)),
              floor,
              ...(master && { masterMode: true }),
            },
          ];
    }),
  );
  return health.length === 0
    ? { problem: 'the page gives no floor its health is on' }
    : { tiers: placed, health };
}

/**
 * Finds the tiers of a mob's page that stand for one of its variants.
 *
 * @remarks
 * The link NEU's mob item carries says which page is the mob's. Within it, in this order:
 *
 * 1. A mob on NEU's dungeon island takes every tier of its name with a floor, at its level
 *    when it has one. Of a mob NEU also lists as `(Master Mode)`, each takes its own mode.
 *    An infobox is no source for it, since its range runs over every floor and both modes.
 * 2. A slayer boss takes the tier of its number, whatever level the page gives it, and by
 *    level only where that number has two forms.
 * 3. A variant with a level takes the tiers of exactly that level, among those of its name,
 *    or, on a page without its name, those whose every word is in its name, else all.
 * 4. A variant without a level takes the page's only tier of its name.
 *
 * The tiers found must state one health. Only a slayer boss's number outweighs a level that
 * differs, since a page can be about a stronger mob of the same name. No tier is joined by
 * its order.
 */
function joinVariant(
  variant: MobVariant,
  tiers: readonly Tier[],
  hasMasterVariant: boolean,
): Join {
  const words = wordsOf(variant.displayName);
  const named = tiers.filter(
    ({ name }) => wordsOf(name).join(' ') === words.join(' '),
  );
  const atLevel = (among: readonly Tier[]) =>
    among.filter(({ level }) => level === variant.level);

  if (variant.islandId === 'dungeon') {
    const own = variant.level === undefined ? named : atLevel(named);
    const master = MASTER_MODE.test(variant.displayName);
    return byFloor(
      hasMasterVariant
        ? own.filter(({ places }) => places[0]?.master === master)
        : own,
    );
  }
  const slayerTier = /_(\d)_BOSS$/.exec(variant.itemId)?.[1];
  const bySlayerTier = tiers.filter(
    (tier) =>
      tier.slayerTier !== undefined && tier.slayerTier === Number(slayerTier),
  );
  if (bySlayerTier.length > 0) {
    // The last tier of some bosses is fought in two forms, of which NEU has the first.
    return oneHealth(
      bySlayerTier.length > 1 ? atLevel(bySlayerTier) : bySlayerTier,
      'the page gives its tier several levels, none of them its own',
    );
  }
  if (variant.level === undefined) {
    return named.length > 1
      ? { problem: `the page gives ${named.length} tiers and NEU no level` }
      : oneHealth(named, 'the page has no mob of its name');
  }
  const partlyNamed = tiers.filter(({ name }) =>
    wordsOf(name).every((word) => words.includes(word)),
  );
  // The names decide before the level does, so a name at another level rules the page out.
  const own = [named, partlyNamed].find((each) => each.length > 0) ?? tiers;
  return oneHealth(
    atLevel(own),
    atLevel(tiers).length > 0
      ? 'the page has its level only under other names'
      : 'the page has no mob of its level',
  );
}

/** Names a mob as the skipped list does: `Blaze [Lv 27]`. */
const labelOf = (name: string, level: number | undefined) =>
  `${withoutTags(name)}${level === undefined ? '' : ` [Lv ${level}]`}`;

/**
 * Joins the wiki's tables to NEU's mob variants; see {@link joinVariant} for the rules.
 *
 * @param tables - The wiki's tables, as served.
 * @param variants - Every mob variant of the import.
 * @param items - Every item of the import, whose wiki links name the mobs' pages.
 * @returns The health of each variant that has one, by the variant's id, and the skipped
 * entries: one per variant without, and one per page of a mob NEU has whose tiers joined
 * no variant, naming them. A mob NEU has no drop table for is not listed: it has no record
 * its health could be missing from.
 * @throws Error when a table does not have the shape the importer reads.
 */
export function readMobHealth(
  tables: MobTables,
  variants: readonly MobVariant[],
  items: readonly Pick<Item, 'id' | 'wikiLinks'>[],
): {
  health: ReadonlyMap<string, readonly MobHealth[]>;
  skipped: CoverageEntry[];
} {
  const pages = tiersByPage(tables);
  const titles = new Map(
    items.map(({ id, wikiLinks }) => [
      id,
      wikiLinks.flatMap((link) => pageTitleOf(link) ?? []),
    ]),
  );
  const withMaster = new Set(
    variants
      .filter(({ displayName }) => MASTER_MODE.test(displayName))
      .map(({ itemId }) => itemId),
  );
  const joins = variants.map((variant) => {
    const own = titles.get(variant.itemId) ?? [];
    const tiers = own.flatMap((title) => pages.get(title) ?? []);
    const join: Join =
      tiers.length === 0
        ? {
            problem:
              own.length === 0
                ? 'NEU links no page of the wiki'
                : `the wiki's tables have no mob on the page ${own.join(' or ')}`,
          }
        : joinVariant(variant, tiers, withMaster.has(variant.itemId));
    return { variant, tiers, join };
  });
  const joined = new Set(
    joins.flatMap(({ join }) => ('tiers' in join ? join.tiers : [])),
  );
  const left = [...new Set(joins.flatMap(({ tiers }) => tiers))].filter(
    (tier) => !joined.has(tier),
  );
  return {
    health: new Map(
      joins.flatMap(({ variant, join }) =>
        'health' in join ? [[variant.id, join.health]] : [],
      ),
    ),
    skipped: [
      ...joins.flatMap(({ variant, join }): CoverageEntry[] =>
        'problem' in join
          ? [
              {
                kind: 'mobHealth',
                file: `items/${variant.itemId}.json`,
                reason: `No health for ${labelOf(variant.displayName, variant.level)}: ${join.problem}.`,
              },
            ]
          : [],
      ),
      ...[...byPage(left)].map(([page, tiers]): CoverageEntry => ({
        kind: 'mobHealth',
        file: page,
        reason: `Health of no mob variant: ${tiers.map(({ name, level, text }) => `${labelOf(name, level)} ${text || 'without health'}`).join('; ')}`,
      })),
    ],
  };
}

/**
 * Where an import's mob health comes from: the wiki's tables as served now, or, for a
 * recorded import, the variants the committed snapshot holds, with the pin and the skipped
 * entries of its meta. The wiki serves only the tables' current state, so a recorded import
 * reuses the health it joined before rather than fetching what may have changed.
 */
export type MobHealthSource =
  | { readonly kind: 'served'; readonly tables: MobTables }
  | {
      readonly kind: 'recorded';
      readonly pin: Meta['wiki']['mobs'];
      readonly mobVariants: readonly MobVariant[];
      readonly skipped: readonly CoverageEntry[];
    };

/**
 * Gives an import's mob variants their health.
 *
 * @param source - The served tables, or the recorded health.
 * @param variants - Every mob variant of the import.
 * @param items - Every item of the import.
 * @returns The variants in the same order, the pin their health comes from, and the skipped
 * entries of kind `mobHealth`.
 * @throws As {@link readMobHealth} does, for served tables.
 */
export function mobHealthOf(
  source: MobHealthSource,
  variants: readonly MobVariant[],
  items: readonly Pick<Item, 'id' | 'wikiLinks'>[],
): {
  pin: Meta['wiki']['mobs'];
  mobVariants: MobVariant[];
  skipped: readonly CoverageEntry[];
} {
  const { pin, health, skipped } =
    source.kind === 'served'
      ? {
          pin: source.tables.pin,
          ...readMobHealth(source.tables, variants, items),
        }
      : {
          pin: source.pin,
          health: new Map(
            source.mobVariants.map((variant) => [variant.id, variant.health]),
          ),
          skipped: source.skipped.filter(({ kind }) => kind === 'mobHealth'),
        };
  return {
    pin,
    mobVariants: variants.map((variant) => {
      const tiers = health.get(variant.id);
      return { ...variant, ...(tiers && { health: tiers }) };
    }),
    skipped,
  };
}
