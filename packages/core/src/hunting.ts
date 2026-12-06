// How an attribute shard is hunted: one method per line, read from the wording the
// Attribute Menu and NEU's drop notes share.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import type { DeepReadonly, ItemCatalog } from './catalog.ts';
import type { DropSource } from './model.ts';
import type { ListedMethod } from './ways.ts';

/**
 * One way to hunt a shard. A line in none of the set wordings is `other`, kept as written,
 * since the menu also names shops, bosses and the Critter Safari in free prose.
 */
export const HuntSchema = Type.Union([
  // "Catch with Lasso.", "Catch with a Fishing Net."
  Type.Object(
    { kind: Type.Literal('catch'), tool: Type.String() },
    { additionalProperties: false },
  ),
  // "Place Hunting Traps in Galatea. (On Land)."
  Type.Object(
    {
      kind: Type.Literal('trap'),
      place: Type.String(),
      condition: Type.Optional(Type.String()),
    },
    { additionalProperties: false },
  ),
  // "Charm Howling Spirit or Pack Spirit.", or in NEU's older wording "Kill Bal while
  // using Salts.": Salts only raise Charm Chance, so both name the one method.
  Type.Object(
    { kind: Type.Literal('charm'), mobs: Type.String() },
    { additionalProperties: false },
  ),
  Type.Object(
    { kind: Type.Literal('other'), text: Type.String() },
    { additionalProperties: false },
  ),
]);
export type Hunt = Static<typeof HuntSchema>;

/**
 * Reads one line naming a hunting method, such as `Place Hunting Traps in Spring Path.`
 * A trailing `(Guaranteed Drop)`, which NEU adds to some Charm lines, is left out with
 * the full stop before it, since no source says what it means.
 *
 * @param line - One method's line, without NEU's leading ` - `.
 * @returns The method it names, or `other` holding the line as written.
 */
export function huntOf(line: string): Hunt {
  const text = line
    .trim()
    .replace(/\s*\(Guaranteed Drop\)$/, '')
    .replace(/\s*\.$/, '');
  const tool = /^Catch with (?:an? )?(.+)$/.exec(text)?.[1];
  if (tool) {
    return { kind: 'catch', tool };
  }
  const trap = /^Place (?:Hunting )?Traps in (.+?)\s*\.?\s*(?:\((.+)\))?$/.exec(
    text,
  );
  if (trap?.[1]) {
    return {
      kind: 'trap',
      place: trap[1],
      ...(trap[2] && { condition: trap[2] }),
    };
  }
  const charm =
    /^Charm (.+)$/.exec(text)?.[1] ??
    /^Kill (.+?) while using\s+Salts$/.exec(text)?.[1];
  if (charm) {
    return { kind: 'charm', mobs: charm };
  }
  return { kind: 'other', text: line.trim() };
}

/**
 * A listed way an `other` hunting line names: `name` under `method`, unless a drop from,
 * or an NPC offer by, one of its `ids` already states it.
 */
export type HuntLineWay = {
  readonly method: ListedMethod;
  readonly name: string;
  readonly ids: readonly string[];
};

/**
 * What an `other` hunting line names. A `stated` line repeats a way a drop from, or an NPC
 * offer by, one of its `ids` states: it makes no way when the item has one, and stays a
 * Hunting way as written when it doesn't. A `listed` line makes its `ways`.
 */
export type HuntLineSources =
  | { readonly kind: 'stated'; readonly ids: readonly string[] }
  | { readonly kind: 'listed'; readonly ways: readonly HuntLineWay[] };

const shop = (seller: string): HuntLineSources => ({
  kind: 'stated',
  ids: [seller],
});
const listed = (...ways: readonly HuntLineWay[]): HuntLineSources => ({
  kind: 'listed',
  ways,
});
/** A tree gift, named as its drop table is. */
const treeGift = (name: string, mob: string): HuntLineWay => ({
  method: 'treeGifts',
  name,
  ids: [mob],
});
const FIG = treeGift('Fig Tree Gift', 'SKYBLOCK_FIG_TREE_GIFTS');
const MANGROVE = treeGift('Mangrove Tree Gift', 'SKYBLOCK_MANGROVE_TREE_GIFTS');
const HELIX = treeGift('Helix Tree Gift', 'SKYBLOCK_HELIX_TREE_GIFTS');

/**
 * The sources an `other` hunting line names, by its exact wording, whether a menu line or a
 * drop note writes it. A line not here, or a `stated` line the item's drops and offers don't
 * state, stays a Hunting way as written.
 */
export const HUNT_LINE_SOURCES: ReadonlyMap<string, HuntLineSources> = new Map([
  ["Purchased in Sanger's Shop.", shop('SANGER_NPC')],
  ["Purchased in Agatha's Shop.", shop('AGATHA_NPC')],
  ["Purchased from Kiara's Shop.", shop('KIARA_NPC')],
  ["Purchased in Miria's Shop.", shop('MIRIA_NPC')],
  ['Purchased in the Bits Shop.', shop('ELIZABETH_NPC')],
  // Its Mining Fiesta condition is not lost: `OFFER_TAGS` gates Brynmor's offer by it.
  [
    "Purchased from Brynmor's Shop while Mayor Cole's Mining Fiesta perk is active.",
    shop('BRYNMOR_NPC'),
  ],
  [
    'Dropped by Tier IV/V Slayer Bosses (except Riftstalker Bloodfiend) at Slayer LVL 5.',
    {
      kind: 'stated',
      ids: [
        'REVENANT_HORROR_4_BOSS',
        'REVENANT_HORROR_5_BOSS',
        'TARANTULA_BROODFATHER_4_BOSS',
        'TARANTULA_BROODFATHER_5_BOSS',
        'SVEN_PACKMASTER_4_BOSS',
        'VOIDGLOOM_SERAPH_4_BOSS',
        'INFERNO_DEMONLORD_4_BOSS',
      ],
    },
  ],
  // NEU has no Kuudra loot, so nothing states it.
  [
    'Obtained from Kuudra.',
    listed({ method: 'kuudra', name: 'Kuudra', ids: [] }),
  ],
  ['Found in Helix Tree Gifts.', listed(HELIX)],
  ['Found in Fig and Mangrove Tree Gifts.', listed(FIG, MANGROVE)],
]);

/**
 * The methods a drop's notes name, in their order. A note starts with ` - `, and NEU
 * wraps a long one onto lines without it, which are joined back before reading.
 *
 * @param notes - A drop source's notes.
 */
export function huntsInNotes(notes: readonly string[]): readonly Hunt[] {
  const joined = notes.reduce<string[]>((all, line) => {
    const last = all.at(-1);
    const text = line.replace(/^\s*-\s*/, '').trim();
    if (/^\s*-\s/.test(line) || last === undefined) {
      all.push(text);
    } else {
      all[all.length - 1] = `${last} ${text}`;
    }
    return all;
  }, []);
  return joined.map((note) => huntOf(note));
}

/**
 * What a drop's notes say about hunting its shard, when it is a hunt rather than a drop: an
 * attribute shard's drop table whose notes name at least one set method, such as a
 * Zealot's `Catch with Pocket Black Hole`. A shard dropped outright, such as by a slayer
 * boss or from a Tree Gift, has notes naming none, and stays a drop.
 *
 * @returns The methods its notes name, then any other note as `other`, which tells how
 * else to get the shard rather than how to hunt this mob. A fusion note is left out, as
 * the shard's fusing lines state it. Empty for a drop.
 */
export function huntsOfDrop(
  catalog: ItemCatalog,
  source: DeepReadonly<DropSource>,
): readonly Hunt[] {
  if (catalog.summaryOf(source.item)?.category !== 'shard') {
    return [];
  }
  const hunts = huntsInNotes(source.notes).filter(
    (hunt) => !(hunt.kind === 'other' && hunt.text.startsWith('Fusing')),
  );
  return hunts.some((hunt) => hunt.kind !== 'other') ? hunts : [];
}
