// The pages of what levels: each slayer, Catacombs and each dungeon class. Pure: the reducer
// finds, moves and edits them here and keeps the XP they show in its state, and
// `view/levels.ts` draws them. The core's goal queries hold every number.
import {
  levelForXp,
  levelGoal,
  slayerGoal,
  slayerLevel,
  xpForLevel,
} from '@r0cksolid/emerald-core';
import type {
  DeepReadonly,
  ItemCatalog,
  LevelGoal,
  SlayerGoal,
  SlayerRecord,
} from '@r0cksolid/emerald-core';
import { CURVE_NAMES, slayerTitle } from '../level-names.ts';
import type { NumberField } from './number-field.ts';
import type { XpTotals } from './opened.ts';
import { bossId } from './ways.ts';

/** Something that levels. Its `id` is what its XP is saved under. */
export type LevelPage =
  | {
      readonly kind: 'slayer';
      readonly id: string;
      readonly slayer: DeepReadonly<SlayerRecord>;
    }
  /** Catacombs or a class, which level on the Catacombs curve. */
  | { readonly kind: 'curve'; readonly id: string; readonly name: string };

/** A curve page's rows, in the order its cursor moves over them. */
export const CURVE_ROWS = ['level', 'xp', 'reach'] as const;

/** A level page on screen. The player's XP is the state's, so every copy shows the same. */
export type LevelScreen = {
  readonly kind: 'levels';
  readonly page: LevelPage;
  /** The selected row: a slayer's tier, or one of {@link CURVE_ROWS}. */
  readonly cursor: number;
  /** The level picked to reach. Without one, or once the XP reaches it, it is the next level. */
  readonly reach?: number | undefined;
  /** The XP, while the player types it. */
  readonly field?: NumberField | undefined;
};

/**
 * The page a text names exactly, but for its case: a slayer by its id, title or boss, such as
 * `wolf`, `wolf slayer` or `sven packmaster`, and Catacombs or a class by its name.
 */
export function levelPageNamed(
  catalog: ItemCatalog,
  text: string,
): LevelPage | undefined {
  const wanted = text.trim().toLowerCase();
  const slayer = catalog.slayers.find((each) =>
    [each.id, slayerTitle(each), each.name].some(
      (name) => name.toLowerCase() === wanted,
    ),
  );
  if (slayer) {
    return { kind: 'slayer', id: slayer.id, slayer };
  }
  const name = CURVE_NAMES.get(wanted);
  return name === undefined ? undefined : { kind: 'curve', id: wanted, name };
}

/** What a page is, in a word, for its palette row and what Enter opens. */
export function levelKind(page: LevelPage): string {
  if (page.kind === 'slayer') {
    return 'slayer';
  }
  return page.id === 'catacombs' ? 'dungeon' : 'class';
}

/** The most XP a page takes: far past any player's, and safe for every query on it. */
export const MAX_XP = 1_000_000_000_000;

/** The total XP the player has on a page, 0 until they enter some. */
export const xpOn = (totals: XpTotals, { id }: LevelPage) =>
  totals.get(id) ?? 0;

/** What is left of a slayer to the level a screen reaches for; no tiers at the highest. */
export function slayerGoalOn(
  catalog: ItemCatalog,
  slayer: DeepReadonly<SlayerRecord>,
  reach: number | undefined,
  xp: number,
): SlayerGoal {
  const next = slayerLevel(slayer, xp) + 1;
  const level = Math.min(Math.max(reach ?? next, next), slayer.levels.length);
  return slayerGoal(catalog, slayer.id, { xp, level });
}

/**
 * What is left of the Catacombs curve to the level a screen reaches for, and where the XP is
 * now. The curve has no highest level, so there is always a next one.
 */
export function curveGoalOn(
  { catacombs }: ItemCatalog,
  reach: number | undefined,
  xp: number,
): LevelGoal {
  const next = levelForXp(catacombs, xp).level + 1;
  const last = levelForXp(catacombs, MAX_XP).level + 1;
  const level = Math.min(Math.max(reach ?? next, next), last);
  return levelGoal(catacombs, { xp, level });
}

/**
 * The XP that what is typed on a page adds to: none on a slayer's, which takes the total as
 * the game's slayer menu shows it, and the start of the level on a curve's, which takes the
 * XP into it as the Catacombs menu does.
 */
export const typedFrom = (
  { catacombs }: ItemCatalog,
  page: LevelPage,
  xp: number,
) =>
  page.kind === 'slayer'
    ? 0
    : xpForLevel(catacombs, levelForXp(catacombs, xp).level);

/** How many rows a level page's cursor moves over. */
export const levelRows = ({ page }: LevelScreen) =>
  page.kind === 'slayer' ? page.slayer.tiers.length : CURVE_ROWS.length;

/** The screen with its XP being typed, on a curve's page in the XP's row. */
export const typing = (
  screen: LevelScreen,
  field: NumberField,
): LevelScreen => ({
  ...screen,
  field,
  cursor:
    screen.page.kind === 'curve' ? CURVE_ROWS.indexOf('xp') : screen.cursor,
});

/** The boss page Enter opens: the selected tier's, on a slayer's page that lists its tiers. */
export function bossOn(
  catalog: ItemCatalog,
  { page, reach, cursor }: LevelScreen,
  xp: number,
): string | undefined {
  if (page.kind !== 'slayer') {
    return undefined;
  }
  const { tiers } = slayerGoalOn(catalog, page.slayer, reach, xp);
  const tier = tiers[cursor]?.tier;
  return tier === undefined ? undefined : bossId(page.slayer.name, tier);
}

/**
 * Left or right on a level page: a slayer's level to reach, or the level its row holds on a
 * curve's page. Changing the level the player is at keeps the XP into it, up to all but one
 * of what that level needs.
 *
 * @returns The screen and the total XP after it.
 */
export function sideways(
  catalog: ItemCatalog,
  screen: LevelScreen,
  xp: number,
  by: -1 | 1,
): { readonly screen: LevelScreen; readonly xp: number } {
  const { page, reach } = screen;
  if (page.kind === 'slayer') {
    const { level } = slayerGoalOn(catalog, page.slayer, reach, xp);
    const moved = slayerGoalOn(catalog, page.slayer, level + by, xp);
    return { screen: { ...screen, reach: moved.level }, xp };
  }
  const goal = curveGoalOn(catalog, reach, xp);
  switch (CURVE_ROWS[screen.cursor]) {
    case 'reach': {
      const moved = curveGoalOn(catalog, goal.level + by, xp);
      return { screen: { ...screen, reach: moved.level }, xp };
    }
    case 'level': {
      const { catacombs } = catalog;
      const { level, xpIntoLevel } = goal.start;
      const last = levelForXp(catacombs, MAX_XP).level;
      const moved = Math.min(Math.max(level + by, 0), last);
      return {
        screen,
        xp: Math.min(
          xpForLevel(catacombs, moved) + xpIntoLevel,
          xpForLevel(catacombs, moved + 1) - 1,
          MAX_XP,
        ),
      };
    }
    default:
      return { screen, xp };
  }
}
