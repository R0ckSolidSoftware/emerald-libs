// What the Attribute Menu sorts its shards by.

/** Shard rarities, lowest first. A shard's code starts with the rarity's letter: `C` to `L`. */
export const SHARD_RARITIES = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY'] as const

export const SHARD_CATEGORIES = ['Forest', 'Water', 'Combat'] as const

/** The Attribute Menu's tabs. A shard sits in exactly one. */
export const SKILL_TABS = [
  'Global',
  'Combat',
  'Hunting',
  'Fishing',
  'Foraging',
  'Farming',
  'Mining',
  'Taming',
  'Enchanting',
  'Alchemy',
] as const
