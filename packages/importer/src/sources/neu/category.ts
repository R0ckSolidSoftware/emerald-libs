// What an item is: the category, names and marks the core's data states, read from NEU's name
// and lore.
import { bookName } from '@r0cksolid/emerald-core'
import { MOB_KINDS, MOB_TYPES, mobTypeLine } from '@r0cksolid/emerald-core/items'
import type { ItemCategory, ItemRecord, MobType } from '@r0cksolid/emerald-core/items'
import { tagOf } from './family.ts'
import type { SourceItem } from './items.ts'

/**
 * An NPC's name: the shown name, then the suffix that marks it, such as `Aatrox (Mayor)`. A
 * mayor's can say more, as in `Barry (Retired Mayor)`.
 */
const NPC_NAME = /^(.+) \((NPC|Rift NPC|(?:[^()]+ )?Mayor)\)$/
/**
 * A mob's name: the shown name, then the suffix that marks it, such as `Agarimoo (Sea Creature)`.
 * NEU writes some in capitals (`Ashfang (MINIBOSS)`) and one without the space before it
 * (`Voracious Spider(Monster)`), so it is matched without regard to either.
 */
const MOB_NAME = new RegExp(`^(.+?) ?\\((${MOB_KINDS.join('|')})\\)$`, 'i')
/**
 * The name of an ordinary item of the Rift, such as `Enigma Soul (Rift)`. NEU marks the
 * items the Rift's shops take or sell this way, not mobs.
 */
const RIFT_NAME = /^(.+) \((Rift)\)$/
/** The name patterns of the categories whose shown name drops the suffix after it. */
const SUFFIXED_NAMES: Partial<Record<ItemCategory, RegExp>> = {
  npc: NPC_NAME,
  mob: MOB_NAME,
  item: RIFT_NAME,
}
/**
 * A run of game glyphs: private-use characters that only an item's page draws, with the
 * whitespace beside them.
 */
const GAME_GLYPHS = /\s*\p{Co}+\s*/gu
/** A shard's closing lore line, such as `COMMON FOREST SHARD (ID C58)`. */
const SHARD_LINE = /^[A-Z_]+ [A-Z ]+ SHARD \(ID [A-Z0-9]+\)$/

/** The last lore line with text on it, or an empty string. */
function lastLoreLine({ lore }: SourceItem): string {
  return lore.findLast((line) => line.trim() !== '') ?? ''
}

/**
 * A mob's types, read from its lore's type lines, in one of three states:
 *
 * - Absent when the lore has no type line, so NEU doesn't say, or when its type lines name
 *   only types outside {@link MOB_TYPES}. Such a type is skipped rather than failing the
 *   import, so lines naming only such types state nothing.
 * - Empty when the type lines read `None!`, the game saying the mob has no type.
 * - Otherwise the types the lines name, in the order the lore names them. Repeated lines,
 *   such as one per boss phase, give the union of their types, each once where it is first
 *   named.
 */
function mobTypesOf(lore: ReadonlyArray<string>): Array<MobType> | undefined {
  const lines = lore.flatMap((line) => {
    const names = mobTypeLine(line)
    return names ? [names] : []
  })
  if (lines.length === 0) {
    return undefined
  }
  const named = new Set(lines.flat())
  const types = [...named].flatMap((name) => MOB_TYPES.find((type) => type === name) ?? [])
  return types.length > 0 || named.size === 0 ? types : undefined
}

/**
 * The rules that decide an item's category, in the order they apply.
 *
 * @remarks
 * The first rule that matches wins; an item no rule matches is an `item`. Rules read the source
 * display name, never a shown one. NPCs and mobs are told by their name's suffix because
 * their ids are inconsistent (`_SC`, `_MAYOR_MONSTER`), while every one carries it.
 */
const CATEGORY_RULES: ReadonlyArray<{
  readonly category: ItemCategory
  readonly matches: (item: SourceItem) => boolean
}> = [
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
    matches: (item) => lastLoreLine(item).endsWith('COSMETIC') || item.id.endsWith('_PERSONALITY'),
  },
  { category: 'npc', matches: (item) => NPC_NAME.test(item.displayName) },
  { category: 'mob', matches: (item) => MOB_NAME.test(item.displayName) },
]

/**
 * Decides which one category an item belongs to.
 *
 * @param item - The item as NEU gives it.
 * @returns The category of the first rule in {@link CATEGORY_RULES} that matches, or
 * `item` when none does.
 */
export function itemCategory(item: SourceItem): ItemCategory {
  return CATEGORY_RULES.find((rule) => rule.matches(item))?.category ?? 'item'
}

/**
 * Derives what an item's record states beside its id, names it and says what it is.
 *
 * @remarks
 * A name is shown without its game glyphs, the private-use characters that only an
 * item's page draws (`Fine Amber Gemstone`, not the same name behind a glyph). An NPC or mob is
 * shown without the suffix its category already states
 * (`Beekeeper Bartholomew`, not `Beekeeper Bartholomew (NPC)`), and an ordinary item
 * without a closing `(Rift)`; a mob keeps its suffix as its `mobKind`, in the casing
 * `MOB_KINDS` gives it (`Ashfang (MINIBOSS)` is Ashfang, a Miniboss). A mob's `mobTypes` are
 * read from its lore by {@link mobTypesOf}, which gives their three states. A levelled enchanted
 * book is shown by the name its lore gives (`Dragon Tracer V`, not `Enchanted Book`). Levels
 * keep the game's spelling here. Mayors and ultimate enchantments carry
 * a badge: an ultimate's id starts with `ULTIMATE_`, though its name often does not say so
 * (`ULTIMATE_CHIMERA` is Chimera).
 *
 * @param item - The item as NEU gives it.
 * @returns The record, without the family, which only the whole import decides.
 */
export function describeItem(item: SourceItem): Omit<ItemRecord, 'family'> {
  const { id, displayName, rarity, lore } = item
  const plainName = displayName.replaceAll(GAME_GLYPHS, ' ').trim()
  const category = itemCategory(item)
  const [, unsuffixed = plainName, suffix = ''] = SUFFIXED_NAMES[category]?.exec(plainName) ?? []
  const book = category === 'enchantedBook' ? bookName(id, lore) : undefined
  const shownName = book?.line ?? unsuffixed
  const mobKind = category === 'mob' ? MOB_KINDS.find((kind) => kind.toLowerCase() === suffix.toLowerCase()) : undefined
  const mobTypes = category === 'mob' ? mobTypesOf(lore) : undefined
  const badge = suffix.endsWith('Mayor') ? 'mayor' : book?.enchantment.startsWith('ULTIMATE_') ? 'ultimate' : undefined
  return {
    id,
    displayName,
    ...(shownName !== displayName && { shownName }),
    rarity,
    category,
    ...(badge && { badge }),
    ...(mobKind && { mobKind }),
    ...(mobTypes && { mobTypes }),
  }
}
