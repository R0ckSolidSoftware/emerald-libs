// The fixed lists of the item and lore records, apart from their schemas, so that code which
// only looks items up needs none of Zod.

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
] as const
export type ItemCategory = (typeof ITEM_CATEGORIES)[number]

/** Every kind of mob a mob's name can mark it as, such as Miniboss, in the casing shown. */
export const MOB_KINDS = [
  'Monster',
  'Creature',
  'Boss',
  'Miniboss',
  'Sea Creature',
  'Event Monster',
  'Event Creature',
  'Event Sea Creature',
] as const
export type MobKind = (typeof MOB_KINDS)[number]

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
] as const
export type MobType = (typeof MOB_TYPES)[number]

/** The skills Hypixel groups collections under, in the order its resource lists them. */
export const SKILLS = ['FARMING', 'MINING', 'COMBAT', 'FORAGING', 'FISHING', 'RIFT'] as const
export type Skill = (typeof SKILLS)[number]

/**
 * Minecraft's sixteen colour codes, the character after `§` in a formatting code, from
 * `0` (black) to `f` (white).
 */
export const STAT_COLOURS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'a', 'b', 'c', 'd', 'e', 'f'] as const
/** The game's colour for a stat: a Minecraft colour code; see {@link STAT_COLOURS}. */
export type StatColour = (typeof STAT_COLOURS)[number]

/** The lore lines that state a property of the item, such as `* Soulbound *`, by what they state. */
export const MARKERS = [
  'soulbound',
  'co-op-soulbound',
  'consumed-on-use',
  'accessory-bag',
  'combinable-in-anvil',
  'collection-item',
  'upgradable-at-kat',
  'animated-skin',
] as const
export type Marker = (typeof MARKERS)[number]
