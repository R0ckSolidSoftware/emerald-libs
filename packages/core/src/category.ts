import { Type } from 'typebox';
import type { Static } from 'typebox';
import { bookName, tagOf } from './family.ts';
import { DEFAULT_LEVEL_STYLE, styledName } from './level-style.ts';
import type { LevelStyle } from './level-style.ts';
import type { Item } from './model.ts';
import type { ItemSummary } from './summary.ts';

/**
 * Every category an item can belong to, in display order: what a player collects and
 * uses first, then the world's characters, then cosmetics.
 */
export const ITEM_CATEGORIES = [
  'item',
  'pet',
  'minion',
  'enchantedBook',
  'shard',
  'npc',
  'mob',
  'skin',
  'furniture',
] as const;
export const ItemCategorySchema = Type.Enum(ITEM_CATEGORIES);
export type ItemCategory = Static<typeof ItemCategorySchema>;

/**
 * An NPC's name: the shown name, then the suffix that marks it, such as `Aatrox (Mayor)`. A
 * mayor's can say more, as in `Barry (Retired Mayor)`.
 */
const NPC_NAME = /^(.+) \((NPC|Rift NPC|(?:[^()]+ )?Mayor)\)$/;
/**
 * Every kind of mob a mob's name can mark it as, such as Miniboss, in the casing shown. NEU
 * writes some in capitals (`Ashfang (MINIBOSS)`) and one without the space before it
 * (`Voracious Spider(Monster)`), so a name's suffix is matched without regard to either.
 */
export const MOB_KINDS = [
  'Monster',
  'Creature',
  'Boss',
  'Miniboss',
  'Sea Creature',
  'Event Monster',
  'Event Creature',
  'Event Sea Creature',
] as const;
export const MobKindSchema = Type.Enum(MOB_KINDS);
export type MobKind = Static<typeof MobKindSchema>;
/** A mob's name: the shown name, then the suffix that marks it, such as `Agarimoo (Sea Creature)`. */
const MOB_NAME = new RegExp(`^(.+?) ?\\((${MOB_KINDS.join('|')})\\)$`, 'i');
/**
 * Every type a mob's lore can give it, such as Mythological. A committed-snapshot test
 * fails when the snapshot names one outside this list.
 */
export const MOB_TYPES = [
  'Airborne',
  'Animal',
  'Aquatic',
  'Arcane',
  'Arthropod',
  'Construct',
  'Critter',
  'Cubic',
  'Elusive',
  'Ender',
  'Frozen',
  'Glacial',
  'Humanoid',
  'Infernal',
  'Magmatic',
  'Mythological',
  'Pest',
  'Shielded',
  'Skeletal',
  'Spooky',
  'Subterranean',
  'Timid',
  'Undead',
  'Wither',
  'Woodland',
] as const;
export const MobTypeSchema = Type.Enum(MOB_TYPES);
export type MobType = Static<typeof MobTypeSchema>;
/** A mob's type line, labelled `Mob Type` or `Mob Types` in any case, and the text after it. */
const MOB_TYPE_LINE = /^Mob Types?:(.*)$/i;
/** A qualifier after a type, such as `Arcane (Phase 1 & 2)`. */
const TYPE_QUALIFIER = /\(.*\)$/;
/**
 * The name of an ordinary item of the Rift, such as `Enigma Soul (Rift)`. NEU marks the
 * items the Rift's shops take or sell this way, not mobs.
 */
const RIFT_NAME = /^(.+) \((Rift)\)$/;
/** The name patterns of the categories whose shown name drops the suffix after it. */
const SUFFIXED_NAMES: Partial<Record<ItemCategory, RegExp>> = {
  npc: NPC_NAME,
  mob: MOB_NAME,
  item: RIFT_NAME,
};
/**
 * A run of game glyphs: private-use characters that only the item page draws, with the
 * whitespace beside them.
 */
const GAME_GLYPHS = /\s*\p{Co}+\s*/gu;
/** A shard's closing lore line, such as `COMMON FOREST SHARD (ID C58)`. */
const SHARD_LINE = /^[A-Z_]+ [A-Z ]+ SHARD \(ID [A-Z0-9]+\)$/;
/** A rune's id, which ends in its level, such as `ANTLERS_RUNE;3`. */
const RUNE_ID = /_RUNE;[0-9]+$/;

/** The last lore line with text on it, or an empty string. */
function lastLoreLine({ lore }: Item): string {
  return lore.findLast((line) => line.trim() !== '') ?? '';
}

/**
 * Reads a lore line as a mob's type line, such as `Mob Types: Aquatic, Animal`, where NEU
 * draws a game glyph before each type. Item details and pages use it to tell the line
 * apart from the rest of a mob's lore.
 *
 * @param line - A lore line, as the snapshot holds it.
 * @returns The types the line names, as written but without their glyphs or a qualifier
 * such as `(Phase 1)`, and none when it reads `None!`; or `undefined` when the line is not
 * a type line.
 */
export function mobTypeLine(line: string): string[] | undefined {
  const [, text] = MOB_TYPE_LINE.exec(line) ?? [];
  if (text === undefined) {
    return undefined;
  }
  if (text.trim() === 'None!') {
    return [];
  }
  return text
    .split(',')
    .map((name) =>
      name.replaceAll(GAME_GLYPHS, '').replace(TYPE_QUALIFIER, '').trim(),
    );
}

/**
 * A mob's types, read from its lore's type lines, in one of three states:
 *
 * - Absent when the lore has no type line, so NEU doesn't say, or when its type lines name
 *   only types outside {@link MOB_TYPES}. Such a type is skipped rather than failing the
 *   catalog, so lines naming only such types state nothing.
 * - Empty when the type lines read `None!`, the game saying the mob has no type.
 * - Otherwise the types the lines name, in the order the lore names them. Repeated lines,
 *   such as one per boss phase, give the union of their types, each once where it is first
 *   named.
 */
function mobTypesOf(lore: readonly string[]): MobType[] | undefined {
  const lines = lore.map(mobTypeLine).filter((names) => names !== undefined);
  if (lines.length === 0) {
    return undefined;
  }
  const named = new Set(lines.flat());
  const types = [...named].flatMap(
    (name) => MOB_TYPES.find((type) => type === name) ?? [],
  );
  return types.length > 0 || named.size === 0 ? types : undefined;
}

/**
 * The rules that decide an item's category, in the order they apply.
 *
 * @remarks
 * The first rule that matches wins; an item no rule matches is an `item`. Rules read the source
 * display name, never a shown one. NPCs and mobs are told by their name's suffix because
 * their ids are inconsistent (`_SC`, `_MAYOR_MONSTER`), while every one carries it.
 */
const CATEGORY_RULES: readonly {
  readonly category: ItemCategory;
  readonly matches: (item: Item) => boolean;
}[] = [
  { category: 'pet', matches: (item) => item.petType !== undefined },
  // The same evidence minion families use: id and name agree on the tier.
  { category: 'minion', matches: (item) => tagOf(item)?.kind === 'minion' },
  {
    category: 'enchantedBook',
    matches: (item) => item.displayName === 'Enchanted Book',
  },
  { category: 'shard', matches: (item) => SHARD_LINE.test(lastLoreLine(item)) },
  { category: 'furniture', matches: (item) => item.lore.includes('Furniture') },
  {
    // Minion skins are not always tagged as cosmetics.
    category: 'skin',
    matches: (item) =>
      lastLoreLine(item).endsWith('COSMETIC') ||
      item.id.endsWith('_PERSONALITY'),
  },
  { category: 'npc', matches: (item) => NPC_NAME.test(item.displayName) },
  { category: 'mob', matches: (item) => MOB_NAME.test(item.displayName) },
];

/**
 * Decides which one category an item belongs to.
 *
 * @param item - The item as the snapshot holds it.
 * @returns The category of the first rule in {@link CATEGORY_RULES} that matches, or
 * `item` when none does.
 */
export function itemCategory(item: Item): ItemCategory {
  return CATEGORY_RULES.find((rule) => rule.matches(item))?.category ?? 'item';
}

/**
 * Derives what search results and cross-references show for an item.
 *
 * @remarks
 * A name is shown without its game glyphs, the private-use characters that only the
 * item page draws (`Fine Amber Gemstone`, not the same name behind a glyph); the item
 * keeps them. An NPC or mob is shown without the suffix its category already states
 * (`Beekeeper Bartholomew`, not `Beekeeper Bartholomew (NPC)`), and an ordinary item
 * without a closing `(Rift)`; a mob keeps its suffix as its `mobKind`, in the casing
 * {@link MOB_KINDS} gives it (`Ashfang (MINIBOSS)` is Ashfang, a Miniboss). A mob's `mobTypes` are read from its lore by {@link mobTypesOf}, which
 * gives their three states. A levelled enchanted book is shown by the name its lore gives
 * (`Dragon Tracer V`, not `Enchanted Book`). Runes, enchanted books and minions write
 * their level in the given style, and every other name keeps the game's spelling. Search
 * matches both the source name and the shown name. Mayors and ultimate enchantments carry
 * a badge: an ultimate's id starts with `ULTIMATE_`, though its name often does not say so
 * (`ULTIMATE_CHIMERA` is Chimera).
 *
 * @param item - The item as the snapshot holds it.
 * @param style - How to write a level in the shown name.
 * @returns A new summary.
 */
export function summarize(
  item: Item,
  style: LevelStyle = DEFAULT_LEVEL_STYLE,
): ItemSummary {
  const { id, rarity, icon } = item;
  const displayName = item.displayName.replaceAll(GAME_GLYPHS, ' ').trim();
  const category = itemCategory(item);
  const [, unsuffixed = displayName, suffix = ''] =
    SUFFIXED_NAMES[category]?.exec(displayName) ?? [];
  const book = category === 'enchantedBook' ? bookName(item) : undefined;
  const mobKind =
    category === 'mob'
      ? MOB_KINDS.find((kind) => kind.toLowerCase() === suffix.toLowerCase())
      : undefined;
  const mobTypes = category === 'mob' ? mobTypesOf(item.lore) : undefined;
  const badge = suffix.endsWith('Mayor')
    ? 'mayor'
    : book?.enchantment.startsWith('ULTIMATE_')
      ? 'ultimate'
      : undefined;
  const shownName = book?.line ?? unsuffixed;
  const hasLevel =
    category === 'enchantedBook' || category === 'minion' || RUNE_ID.test(id);
  return {
    id,
    displayName: hasLevel ? styledName(shownName, style) : shownName,
    rarity,
    icon,
    category,
    ...(badge && { badge }),
    ...(mobKind && { mobKind }),
    ...(mobTypes && { mobTypes }),
  };
}

/**
 * Whether an id is a starred item's, such as `STARRED_TERMINATOR`. It is made from the
 * unstarred item, `TERMINATOR`, and shows the same name, so a plain name means the
 * unstarred one: search ranks it first, and a lookup by name should pick it.
 */
export const isStarred = (id: string) => id.startsWith('STARRED_');
