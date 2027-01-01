/** The skills Hypixel's items resource awards XP in, the collection skills' order first. */
export const XP_SKILLS = ['FARMING', 'MINING', 'COMBAT', 'FORAGING', 'FISHING', 'ALCHEMY'] as const
export type XpSkill = (typeof XP_SKILLS)[number]

/**
 * The actions Hypixel's items resource awards XP for. `BREAK_BLOCK` names the block broken,
 * not the item gained, so a melon block's XP is the melon block's record, not the slice's.
 */
export const XP_ACTIONS = ['BREAK_BLOCK', 'COLLECT_ITEM', 'FISH_ITEM', 'MINION_STORAGE', 'INGREDIENT_BREW'] as const
export type XpAction = (typeof XP_ACTIONS)[number]
