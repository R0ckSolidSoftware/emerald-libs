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
  /** The number of a curve's selected row, or a slayer's XP, while the player types it. */
  readonly field?: NumberField | undefined;
};

/** The names the palette finds a page by, the one it shows first. */
const namesOf = (page: LevelPage): readonly [string, ...string[]] =>
  page.kind === 'slayer'
    ? [slayerTitle(page.slayer), page.id, page.slayer.name]
    : [page.name];

/**
 * The pages a query finds, best first, each with how many of the core's search rows for that
 * query stand above it. One it names exactly but for its case, such as `wolf`, `wolf slayer`
 * or `sven packmaster`, stands above them all; part of a name, such as `cata`, ranks as the
 * search ranks an item's.
 */
export function levelPagesFor(
  catalog: ItemCatalog,
  query: string,
): readonly { readonly page: LevelPage; readonly above: number }[] {
  const wanted = query.trim().toLowerCase();
  const pages: readonly LevelPage[] = [
    ...catalog.slayers.map((slayer) => ({
      kind: 'slayer' as const,
      id: slayer.id,
      slayer,
    })),
    ...[...CURVE_NAMES].map(([id, name]) => ({
      kind: 'curve' as const,
      id,
      name,
    })),
  ];
  const places = catalog.searchPlaces(query, pages.map(namesOf));
  return pages
    .flatMap((page, index) => {
      const exact = namesOf(page).some((name) => name.toLowerCase() === wanted);
      const above = exact ? 0 : places[index];
      return above === undefined ? [] : [{ page, above }];
    })
    .toSorted((a, b) => a.above - b.above);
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

/** The total XP at the start of the level the player is at on the Catacombs curve. */
const levelStart = ({ catacombs }: ItemCatalog, xp: number) =>
  xpForLevel(catacombs, levelForXp(catacombs, xp).level);

/** The most the selected row's number field takes; a level has no limit until it is entered. */
export function fieldMax(
  catalog: ItemCatalog,
  { page, cursor }: LevelScreen,
  xp: number,
): number | undefined {
  if (page.kind === 'slayer') {
    return MAX_XP;
  }
  return CURVE_ROWS[cursor] === 'xp'
    ? MAX_XP - levelStart(catalog, xp)
    : undefined;
}

/**
 * A page as it opens. A curve's starts on the XP, not the level above it, so a player who
 * knows only their total can type it straight away.
 */
export const openedLevels = (page: LevelPage): LevelScreen => ({
  kind: 'levels',
  page,
  cursor: page.kind === 'curve' ? CURVE_ROWS.indexOf('xp') : 0,
});

/** How many rows a level page's cursor moves over. */
export const levelRows = ({ page }: LevelScreen) =>
  page.kind === 'slayer' ? page.slayer.tiers.length : CURVE_ROWS.length;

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

/** A level page's screen and its total XP after a change. */
type Changed = { readonly screen: LevelScreen; readonly xp: number };

/**
 * Puts a number in the selected row, typed there or stepped to: the total XP on a slayer's
 * page, as the game's slayer menu shows it, and on a curve's a level or the XP into the level
 * the player is at, as the Catacombs menu shows them. A level the curve has no room for
 * becomes the nearest one it has, and for Reach one the player is past the next. Changing the
 * level the player is at keeps the XP into it, up to all but one of what that level needs.
 */
export function enter(
  catalog: ItemCatalog,
  screen: LevelScreen,
  xp: number,
  value: number,
): Changed {
  if (screen.page.kind === 'slayer') {
    return { screen, xp: value };
  }
  switch (CURVE_ROWS[screen.cursor]) {
    case 'level': {
      const { catacombs } = catalog;
      const { xpIntoLevel } = levelForXp(catacombs, xp);
      const last = levelForXp(catacombs, MAX_XP).level;
      const level = Math.min(Math.max(value, 0), last);
      return {
        screen,
        xp: Math.min(
          xpForLevel(catacombs, level) + xpIntoLevel,
          xpForLevel(catacombs, level + 1) - 1,
          MAX_XP,
        ),
      };
    }
    case 'xp':
      return { screen, xp: levelStart(catalog, xp) + value };
    case 'reach': {
      const { level } = curveGoalOn(catalog, value, xp);
      return { screen: { ...screen, reach: level }, xp };
    }
    default:
      return { screen, xp };
  }
}

/** Left or right on a level page: a slayer's level to reach, or the level a curve's row holds. */
export function sideways(
  catalog: ItemCatalog,
  screen: LevelScreen,
  xp: number,
  by: -1 | 1,
): Changed {
  const { page, reach } = screen;
  if (page.kind === 'slayer') {
    const { level } = slayerGoalOn(catalog, page.slayer, reach, xp);
    const moved = slayerGoalOn(catalog, page.slayer, level + by, xp);
    return { screen: { ...screen, reach: moved.level }, xp };
  }
  const goal = curveGoalOn(catalog, reach, xp);
  switch (CURVE_ROWS[screen.cursor]) {
    case 'level':
      return enter(catalog, screen, xp, goal.start.level + by);
    case 'reach':
      return enter(catalog, screen, xp, goal.level + by);
    default:
      return { screen, xp };
  }
}
