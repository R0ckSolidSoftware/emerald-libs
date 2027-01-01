// What each kind of page holds, read from the catalog. Pure data: the view lays it out.
import {
  givesItem,
  huntsOfDrop,
  itemWays,
  mobTypeLine,
  sortDropSources,
} from '@r0cksolid/emerald-core';
import type {
  DeepReadonly,
  DropSource,
  Hunt,
  ItemCatalog,
  MobHealth,
  NpcPlace,
  NpcRecipe,
  Recipe,
  Way,
} from '@r0cksolid/emerald-core';
import type { GreenhouseLayout } from '@r0cksolid/emerald-core/greenhouse';
import { greenhouseKey, layoutFor } from '../format-greenhouse.ts';
import type { PlantKind } from '../format-greenhouse.ts';

/** One way to hunt a shard from a mob: the shard, and the method. */
export type MobHunt = { readonly item: string; readonly hunt: Hunt };

/** One of a mob's variants, such as Zealot (Enderchest): its tab label, health, drops and hunts. */
export type MobVariant = {
  /** Its drop table, as a way line's target names it. */
  readonly table: string;
  readonly label: string;
  readonly level: number | undefined;
  /** The island NEU shows it on, by name, when the data has one. */
  readonly island: string | undefined;
  /** Its health, one entry per floor for a dungeon mob; empty when the data has none. */
  readonly health: DeepReadonly<MobHealth[]>;
  /** Its requirement lines, such as a skill level, without the heading. */
  readonly needs: readonly string[];
  /** What it drops, best odds first as `sortDropSources` orders them, each identical drop once. */
  readonly drops: readonly DeepReadonly<DropSource>[];
  /** The shards hunted from it, one row per method. */
  readonly hunts: readonly MobHunt[];
};

/**
 * A mob's page: what its lore says, and what each of its variants drops. Its kind and
 * types are its summary's.
 */
export type Mob = {
  readonly id: string;
  /** The lore's prose: where it lives and how it behaves, without its type lines. */
  readonly about: string;
  readonly variants: readonly MobVariant[];
};

/** An NPC's page: where it stands, what its lore says, and what it sells. */
export type Npc = {
  readonly id: string;
  /** Its island and coordinates, when the data places it. */
  readonly place: DeepReadonly<NpcPlace> | undefined;
  readonly about: string;
  readonly offers: DeepReadonly<NpcRecipe[]>;
};

/**
 * An item with no known way: the ways listed for it that don't give it, such as a book's
 * Enchantment Table, and the recipes it is used in, one per output.
 */
export type NoWay = {
  readonly id: string;
  readonly ways: readonly Way[];
  readonly uses: DeepReadonly<Recipe[]>;
};

/** A mutation's Greenhouse page: how the layout query says to spawn it. */
export type Greenhouse = {
  readonly id: string;
  readonly answer: GreenhouseLayout;
};

/**
 * A legend plant with an item, which its page row opens; Fire has none. `legendIndex` is
 * its kind's place in the legend, which colours its letters.
 */
export type PlantRow = PlantKind & {
  readonly item: string;
  readonly legendIndex: number;
};

/** A note line without NEU's leading ` - `. */
export const noteText = (line: string) => line.replace(/^\s*-\s*/, '').trim();

/** Rows whose key repeats one before them dropped, keeping the first. */
const unique = <Row>(
  rows: readonly Row[],
  key: (row: Row) => string,
): Row[] => {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const each = key(row);
    if (seen.has(each)) {
      return false;
    }
    seen.add(each);
    return true;
  });
};

/**
 * Each variant's tab label: its name when the variants' names differ, and its level when
 * another variant shares that name (`Zealot (Special)`, `Blaze`, `Lv 25`).
 */
function variantLabels(mobs: ItemCatalog['mobVariants']) {
  const named = new Set(mobs.map((mob) => mob.displayName)).size > 1;
  return mobs.map((mob) => {
    const shared = mobs.some(
      (other) => other !== mob && other.displayName === mob.displayName,
    );
    const level = shared && mob.level !== undefined ? `Lv ${mob.level}` : '';
    return (
      [named ? mob.displayName : '', level].filter(Boolean).join(' ') || mob.id
    );
  });
}

/**
 * An island's name, for a variant without drops: the catalog names a mob's island only on its
 * drops, so this is any other mob's there.
 */
const islandNamed = (catalog: ItemCatalog, islandId: string | undefined) =>
  catalog.mobVariants
    .filter((variant) => variant.islandId === islandId)
    .flatMap(({ itemId }) => catalog.dropsOf(itemId))
    .find(({ mob }) => mob.islandId === islandId)?.mob.island;

/**
 * A mob's page, read from its lore and its variants, in the catalog's order. Each has a drop
 * table of its own, since variants drop different things at different odds; one the data gives
 * no drops is kept for its level and health. A shard's table that is a hunt
 * (see `huntsOfDrop`) is left out of the drops and its methods kept instead; a shard
 * dropped outright, such as by a slayer boss, stays a drop.
 */
export function mobOf(catalog: ItemCatalog, id: string): Mob {
  const lore = catalog.item(id)?.lore ?? [];
  const tables = catalog.dropsOf(id);
  const mobs = catalog.mobVariants.filter(({ itemId }) => itemId === id);
  const labels = variantLabels(mobs);
  return {
    id,
    about: lore
      .map((line) => line.trim())
      .filter(
        (line) =>
          line &&
          mobTypeLine(line) === undefined &&
          // The closing rarity and kind line, such as `MONSTER`.
          !/^[A-Z_ ]+$/.test(line),
      )
      .join(' '),
    variants: mobs.map((mob, index) => {
      const drops = tables.filter((drop) => drop.mob.id === mob.id);
      return {
        table: mob.id,
        label: labels[index] ?? mob.id,
        level: mob.level,
        island: drops[0]?.mob.island ?? islandNamed(catalog, mob.islandId),
        health: mob.health ?? [],
        needs: mob.requirements
          .filter((line) => !/^Requirements:?$/.test(line.trim()))
          .map(noteText),
        drops: sortDropSources(
          unique(
            drops.filter((drop) => huntsOfDrop(catalog, drop).length === 0),
            (drop) =>
              JSON.stringify([
                drop.item,
                drop.chance,
                drop.minCount,
                drop.maxCount,
                drop.qualifier,
                drop.notes,
              ]),
          ),
        ),
        hunts: unique(
          drops.flatMap((drop) =>
            huntsOfDrop(catalog, drop)
              // Any other note tells how else to get the shard, not how to hunt this mob.
              .filter((hunt) => hunt.kind !== 'other')
              .map((hunt) => ({ item: drop.item, hunt })),
          ),
          (row) => JSON.stringify(row),
        ),
      };
    }),
  };
}

/** An NPC's page: where it stands, its lore, and what it sells. */
export const npcOf = (catalog: ItemCatalog, id: string): Npc => ({
  id,
  place: catalog.npcOf(id),
  about: (catalog.item(id)?.lore ?? [])
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' '),
  offers: catalog.offersBy(id),
});

/** The page of an item with no known way (see {@link NoWay}). */
export const noWayOf = (catalog: ItemCatalog, id: string): NoWay => ({
  id,
  ways: itemWays(catalog, id),
  uses: unique(catalog.usesOf(id), (recipe) => recipe.output),
});

/** The page of a Greenhouse mutation. */
export const greenhouseOf = (catalog: ItemCatalog, id: string): Greenhouse => ({
  id,
  answer: layoutFor(catalog, id),
});

/**
 * A page as its screen holds it: a mob with its chosen variant, an NPC, a no-way item or a
 * Greenhouse mutation.
 */
export type Page =
  | { readonly kind: 'mob'; readonly mob: Mob; readonly variant: number }
  | { readonly kind: 'npc'; readonly npc: Npc }
  | { readonly kind: 'noWay'; readonly page: NoWay }
  | { readonly kind: 'greenhouse'; readonly greenhouse: Greenhouse };

/** Where Enter on an item leads: its mob, NPC or Greenhouse page, a no-way page, or its quest. */
export type Destination = Page['kind'] | 'quest';

/**
 * Where Enter on an item leads, which the reducer opens and the palette's hint names. An
 * item no way gives has no quest, even when the Enchantment Table is listed for it. A
 * Greenhouse mutation's way is its layout, so it is never a no-way item.
 */
export function destinationOf(catalog: ItemCatalog, id: string): Destination {
  const category = catalog.summaryOf(id)?.category;
  if (category === 'mob' || category === 'npc') {
    return category;
  }
  if (catalog.greenhouse.get(id)) {
    return 'greenhouse';
  }
  if (!itemWays(catalog, id).some(givesItem)) {
    return 'noWay';
  }
  return 'quest';
}

/**
 * An item's page of the given kind, a mob's on the variant of `table`, or else on the first
 * with drops, if any has some.
 */
export function pageOf(
  catalog: ItemCatalog,
  kind: Page['kind'],
  id: string,
  table?: string,
): Page {
  switch (kind) {
    case 'mob': {
      const mob = mobOf(catalog, id);
      const indexOf = (wanted: string | undefined) =>
        mob.variants.findIndex((each) => each.table === wanted);
      const asked = indexOf(table);
      const dropping = indexOf(catalog.dropsOf(id)[0]?.mob.id);
      return { kind, mob, variant: Math.max(0, asked < 0 ? dropping : asked) };
    }
    case 'npc':
      return { kind, npc: npcOf(catalog, id) };
    case 'noWay':
      return { kind, page: noWayOf(catalog, id) };
    case 'greenhouse':
      return { kind, greenhouse: greenhouseOf(catalog, id) };
  }
}

/** An NPC's offer as a page row, which opens what it sells. */
export type OfferRow = {
  readonly item: string;
  readonly offer: DeepReadonly<NpcRecipe>;
};

/** A recipe an item is used in as a page row, which opens the recipe's output. */
export type UseRow = {
  readonly item: string;
  readonly recipe: DeepReadonly<Recipe>;
};

/** One of a page's tables, its rows in order, each naming the item it opens. */
export type Section =
  | {
      readonly kind: 'drops';
      readonly rows: readonly DeepReadonly<DropSource>[];
    }
  | { readonly kind: 'hunts'; readonly rows: readonly MobHunt[] }
  | { readonly kind: 'plants'; readonly rows: readonly PlantRow[] }
  | { readonly kind: 'offers'; readonly rows: readonly OfferRow[] }
  | { readonly kind: 'uses'; readonly rows: readonly UseRow[] };

/**
 * A page's tables in the order it shows them, which is the order its cursor moves through
 * their rows: the view draws these, and the reducer opens {@link rowItems} of them. A mob
 * only hunted, such as an Axolotl, has no empty Drops table.
 */
export function sectionsOf(page: Page): readonly Section[] {
  switch (page.kind) {
    case 'mob': {
      const variant = page.mob.variants[page.variant];
      const drops = variant?.drops ?? [];
      const hunts = variant?.hunts ?? [];
      return [
        ...(drops.length > 0 || hunts.length === 0
          ? [{ kind: 'drops' as const, rows: drops }]
          : []),
        ...(hunts.length > 0 ? [{ kind: 'hunts' as const, rows: hunts }] : []),
      ];
    }
    case 'npc':
      return [
        {
          kind: 'offers',
          rows: page.npc.offers.map((offer) => ({ item: offer.output, offer })),
        },
      ];
    case 'noWay':
      return [
        {
          kind: 'uses',
          rows: page.page.uses.map((recipe) => ({
            item: recipe.output,
            recipe,
          })),
        },
      ];
    case 'greenhouse': {
      const { answer } = page.greenhouse;
      if (answer.kind === 'special') {
        return [];
      }
      const rows = greenhouseKey(answer).kinds.flatMap((kind, legendIndex) =>
        kind.placed.plant.kind === 'item'
          ? [{ ...kind, item: kind.placed.plant.id, legendIndex }]
          : [],
      );
      return [{ kind: 'plants', rows }];
    }
  }
}

/**
 * The item each row of the sections opens, in the cursor's order: the reducer opens the
 * selected one, and the page's strip names it.
 */
export const rowItems = (sections: readonly Section[]): readonly string[] =>
  sections.flatMap((section) => section.rows.map((row) => row.item));
