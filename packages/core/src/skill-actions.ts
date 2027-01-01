// Skill actions: the skill XP an item earns for an action, such as breaking its block or
// fishing it up, as Hypixel's items resource states it. A block-breaking action is the
// evidence that an aggregate collection's member is gathered by hand.
import { z } from 'zod';
import { IdSchema } from './shared/schema.ts';

/** The skills Hypixel's items resource awards XP in, the collection skills' order first. */
export const XP_SKILLS = [
  'FARMING',
  'MINING',
  'COMBAT',
  'FORAGING',
  'FISHING',
  'ALCHEMY',
] as const;
export type XpSkill = (typeof XP_SKILLS)[number];

/**
 * The actions Hypixel's items resource awards XP for. `BREAK_BLOCK` names the block broken,
 * not the item gained, so a melon block's XP is the melon block's record, not the slice's.
 */
export const XP_ACTIONS = [
  'BREAK_BLOCK',
  'COLLECT_ITEM',
  'FISH_ITEM',
  'MINION_STORAGE',
  'INGREDIENT_BREW',
] as const;
export type XpAction = (typeof XP_ACTIONS)[number];

/** One skill action: an item, the skill and action it earns XP for, and how much. */
export const SkillActionSchema = z.strictObject({
  item: IdSchema,
  skill: z.enum(XP_SKILLS),
  action: z.enum(XP_ACTIONS),
  xp: z.number().min(0),
});
export type SkillAction = z.infer<typeof SkillActionSchema>;
