// What a mob's, an NPC's and a no-way item's pages hold, read from the catalog. Pure data:
// the view lays it out.
import type {
  DeepReadonly,
  DropSource,
  ItemCatalog,
  NpcRecipe,
  Recipe,
} from '@grind/core';

/** One way to hunt a shard from a mob: the method, and what else its note says. */
export type Hunt = {
  readonly item: string;
  readonly method: string;
  readonly note: string;
};

/** One of a mob's variants, such as Zealot (Enderchest): its tab label, drops and hunts. */
export type MobVariant = {
  readonly label: string;
  readonly level: number | undefined;
  /** Its requirement lines, such as a skill level, without the heading. */
  readonly needs: readonly string[];
  /** What it drops, best odds first, each identical drop once. */
  readonly drops: readonly DeepReadonly<DropSource>[];
  /** The shards hunted from it, one row per method. */
  readonly hunts: readonly Hunt[];
};

/** A mob's page: what its lore says, and what each of its variants drops. */
export type Mob = {
  readonly id: string;
  /** The lore's prose: where it lives and how it behaves. */
  readonly about: string;
  readonly types: string | undefined;
  /** Each health line of its lore, such as `13,000` or `200.000.000 (MM)`. */
  readonly health: readonly string[];
  readonly variants: readonly MobVariant[];
};

/** An NPC's page: what its lore says, and what it sells. */
export type Npc = {
  readonly id: string;
  readonly about: string;
  readonly offers: DeepReadonly<NpcRecipe[]>;
};

/** An item with no known way: the recipes it is used in, one per output. */
export type NoWay = {
  readonly id: string;
  readonly count: number;
  readonly uses: DeepReadonly<Recipe[]>;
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
    if (seen.has(each)) return false;
    seen.add(each);
    return true;
  });
};

/** One hunting note, without its full stop, as the method it names. */
function huntMethod(note: string): Omit<Hunt, 'item'> {
  const text = note.replace(/\.$/, '');
  const tool = /^Catch with (?:an? )?(.+)$/.exec(text);
  if (tool?.[1]) return { method: tool[1], note: '' };
  const trap =
    /^Place (?:Hunting )?Traps in (.+?)\s*\.?\s*(\(Underwater\))?$/.exec(text);
  if (trap?.[1])
    return {
      method: 'Hunting Trap',
      note: [trap[1], trap[2]].filter(Boolean).join(' '),
    };
  if (text.startsWith('Charm ')) return { method: 'Charm', note: '' };
  const salts = /^Kill (.+?) while using\s+Salts$/.exec(text);
  if (salts?.[1]) return { method: 'Salts', note: `kill ${salts[1]}` };
  return { method: 'Other', note: note };
}

/**
 * The ways a shard is hunted, one per note, in the order its drop names them: Pocket
 * Black Hole, Salts (`kill Zealot`), Hunting Trap (`Murkwater Depths`), Lasso, Fishing
 * Net, Charm. A note starts with ` - `, and NEU wraps a long one onto lines without it,
 * which are joined back. A note that names no method is an `Other` way, shown whole.
 */
export function huntMethods(
  notes: readonly string[],
): readonly Omit<Hunt, 'item'>[] {
  const joined = notes.reduce<string[]>((all, line) => {
    const last = all.at(-1);
    if (/^\s*-\s/.test(line) || last === undefined) all.push(noteText(line));
    else all[all.length - 1] = `${last} ${line.trim()}`;
    return all;
  }, []);
  return joined.map(huntMethod);
}

/**
 * Each variant's tab label: its name when the variants' names differ, and its level when
 * another variant shares that name (`Zealot (Special)`, `Blaze`, `Lv 25`).
 */
function variantLabels(mobs: readonly DeepReadonly<DropSource['mob']>[]) {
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

const percentOf = ({ chance }: DeepReadonly<DropSource>) =>
  chance.kind === 'parsed' ? chance.percent : -1;

/**
 * A mob's page, read from its lore and its drop tables. Each drop table is a variant,
 * since variants drop different things at different odds. A shard's "drop" is caught
 * by hunting, not dropped, so its 100% ×1 is left out and its methods kept instead.
 */
export function mobOf(catalog: ItemCatalog, id: string): Mob {
  const lore = catalog.item(id)?.lore ?? [];
  const tables = catalog.dropsOf(id);
  const mobs = unique(
    tables.map((drop) => drop.mob),
    (mob) => mob.id,
  );
  const labels = variantLabels(mobs);
  const isShard = (drop: DeepReadonly<DropSource>) =>
    catalog.summaryOf(drop.item)?.category === 'shard';
  const health = lore.flatMap((line) => {
    const match = /^❤ Health\s*(\(.*?\))?\s*:\s*(.*)$/.exec(line);
    return match ? [[match[2], match[1]].filter(Boolean).join(' ')] : [];
  });
  return {
    id,
    about: lore
      .map((line) => line.trim())
      .filter(
        (line) =>
          line &&
          !line.startsWith('❤') &&
          !line.startsWith('Mob Types:') &&
          // The closing rarity and kind line, such as `MONSTER`.
          !/^[A-Z_ ]+$/.test(line),
      )
      .join(' '),
    types: lore
      .find((line) => line.startsWith('Mob Types:'))
      ?.replace('Mob Types:', '')
      .trim(),
    health,
    variants: mobs.map((mob, index) => {
      const drops = tables.filter((drop) => drop.mob.id === mob.id);
      return {
        label: labels[index] ?? mob.id,
        level: mob.level,
        needs: (drops[0]?.mobRequirements ?? [])
          .filter((line) => !/^Requirements:?$/.test(line.trim()))
          .map(noteText),
        drops: unique(
          drops.filter((drop) => !isShard(drop)),
          (drop) =>
            JSON.stringify([
              drop.item,
              drop.chance,
              drop.minCount,
              drop.maxCount,
              drop.qualifier,
              drop.notes,
            ]),
        ).sort((a, b) => percentOf(b) - percentOf(a)),
        hunts: unique(
          drops.filter(isShard).flatMap((drop) =>
            huntMethods(drop.notes).map((way) => ({
              item: drop.item,
              ...way,
            })),
          ),
          (hunt) => `${hunt.item}|${hunt.method}|${hunt.note}`,
        ),
      };
    }),
  };
}

/** An NPC's page: its lore, and what it sells. */
export const npcOf = (catalog: ItemCatalog, id: string): Npc => ({
  id,
  about: (catalog.item(id)?.lore ?? [])
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' '),
  offers: catalog.offersBy(id),
});

/** The page of an item with no known way: what it is used in, each output once. */
export const noWayOf = (
  catalog: ItemCatalog,
  id: string,
  count: number,
): NoWay => ({
  id,
  count,
  uses: unique(catalog.usesOf(id), (recipe) => recipe.output),
});
