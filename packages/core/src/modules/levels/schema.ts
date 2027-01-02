// What levels: the slayers, and the level curve Catacombs and the dungeon classes share, with
// what gives XP towards them and towards the skills.
import { z } from 'zod'
import type { DeepReadonly } from '../../shared/deep-readonly.ts'
import { SCHEMA_VERSION } from '../../shared/schema-version.ts'
import { CostSchema, IdSchema, ImmutableArray } from '../../shared/schema.ts'
import { XP_ACTIONS, XP_SKILLS } from './skill-actions.ts'
import { SLAYERS } from './slayer.ts'

/** A positive whole amount of XP, which `z.int()` keeps small enough to count exactly. */
const XpSchema = z.int().min(1)

/** A whole level, from 0. */
const LevelSchema = z.int().min(0)

/** One tier of a slayer's boss: the slayer XP a kill gives, and what starting one costs. */
export const SlayerTierSchema = z.strictObject({
  tier: z.int().min(1),
  xp: XpSchema,
  cost: CostSchema,
})
export type SlayerTier = z.infer<typeof SlayerTierSchema>

/**
 * A slayer: its boss's shown name, the total XP each level needs, level 1 first, and its
 * boss's tiers, tier 1 first. Its highest level is `levels.length`, and its highest tier
 * `tiers.length`.
 */
export const SlayerRecordSchema = z.strictObject({
  id: z.enum(SLAYERS),
  name: z.string().min(1),
  levels: ImmutableArray(XpSchema),
  tiers: ImmutableArray(SlayerTierSchema),
})
export type SlayerRecord = z.infer<typeof SlayerRecordSchema>

/**
 * A level curve: the total XP each level needs up to its cap, level 1 first, as a slayer
 * record's `levels` holds them, then the XP each level past the cap takes.
 *
 * @remarks
 * `levels[n − 1]` is the total to reach level n from 0 XP, so the cap is its length and
 * level 0 needs nothing. The totals rise, which the schema can't state and the importer
 * checks. Past the cap, every level takes `overflowXp` more, up to the largest total a
 * number holds exactly.
 */
export const LevelCurveSchema = z.strictObject({
  levels: z.array(XpSchema).min(1).readonly(),
  overflowXp: XpSchema,
})
export type LevelCurve = DeepReadonly<z.infer<typeof LevelCurveSchema>>

/**
 * The Catacombs XP one run of a floor gives before any bonus, such as the score's or that of
 * the day's first runs. A floor the wiki states none for has no record.
 */
export const FloorXpSchema = z.strictObject({
  floor: z.int().min(1).max(7),
  masterMode: z.boolean(),
  baseXp: XpSchema,
})
export type FloorXp = z.infer<typeof FloorXpSchema>

/**
 * One skill action: an item, the skill and action it earns XP for, such as breaking its block
 * or fishing it up, and how much. A block-breaking action is the evidence that an aggregate
 * collection's member is gathered by hand.
 */
export const SkillActionSchema = z.strictObject({
  item: IdSchema,
  skill: z.enum(XP_SKILLS),
  action: z.enum(XP_ACTIONS),
  xp: z.number().min(0),
})
export type SkillAction = z.infer<typeof SkillActionSchema>

/** What `levels.json` holds. */
export const LevelsDataSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** One record per slayer, in `SLAYERS` order. */
  slayers: ImmutableArray(SlayerRecordSchema),
  /** The XP each Catacombs level takes; see docs/ITEMS.md, "Catacombs levels". */
  catacombs: LevelCurveSchema,
  /** One record per Catacombs floor and mode the wiki states a run's XP for, by floor, the normal mode before Master Mode. */
  floorXp: ImmutableArray(FloorXpSchema),
  /** One record per item, skill and action Hypixel's items resource awards XP for, by item id, then skill and action in `XP_SKILLS` and `XP_ACTIONS` order. */
  skillActions: ImmutableArray(SkillActionSchema),
})
export type LevelsData = z.infer<typeof LevelsDataSchema>

/** One tier's share of a goal: the XP a kill gives, the kills that reach it, and their cost. */
export const SlayerGoalTierSchema = z.strictObject({
  tier: z.int().min(1),
  xp: XpSchema,
  bosses: z.int().min(1),
  cost: CostSchema,
})
export type SlayerGoalTier = DeepReadonly<z.infer<typeof SlayerGoalTierSchema>>

/** What it takes to reach a slayer level from some XP, one tier at a time. */
export const SlayerGoalSchema = z.strictObject({
  slayer: z.enum(SLAYERS),
  xp: z.int().min(0),
  level: z.int().min(1),
  xpNeeded: z.int().min(0),
  tiers: ImmutableArray(SlayerGoalTierSchema),
})
export type SlayerGoal = DeepReadonly<z.infer<typeof SlayerGoalSchema>>

/** Where a total XP stands on a curve: its level, and its progress towards the next. */
export const LevelProgressSchema = z.strictObject({
  level: LevelSchema,
  /** The XP past the total that `level` takes. */
  xpIntoLevel: z.number().min(0),
  /** The XP the next level takes, from the start of `level`. */
  xpForNextLevel: XpSchema,
})
export type LevelProgress = DeepReadonly<z.infer<typeof LevelProgressSchema>>

/**
 * What it takes to reach a level from some XP, shaped as a slayer goal is: the XP given,
 * the level, the XP still needed, and where the XP given stands.
 */
export const LevelGoalSchema = z.strictObject({
  xp: z.number().min(0),
  level: LevelSchema,
  /** The XP still needed, 0 once `level` is reached. */
  xpNeeded: z.number().min(0),
  start: LevelProgressSchema,
})
export type LevelGoal = DeepReadonly<z.infer<typeof LevelGoalSchema>>
