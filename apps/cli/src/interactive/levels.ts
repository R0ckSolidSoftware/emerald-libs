// The pages of what levels: each slayer, Catacombs and each dungeon class. Pure: the reducer
// finds, moves and edits them here and keeps the XP they show in its state, and
// `view/levels.ts` draws them. The core's goal queries hold every number.
import {
  levelForXp,
  levelGoal,
  slayerGoal,
  slayerLevel,
  toRoman,
  xpForLevel,
} from '@r0cksolid/emerald-core';
import type {
  DeepReadonly,
  FloorXp,
  ItemCatalog,
  LevelGoal,
  SlayerGoal,
  SlayerRecord,
} from '@r0cksolid/emerald-core';
import { CURVE_NAMES, slayerTitle } from '../level-names.ts';
import type { NumberField } from './number-field.ts';
import type { SavedXp } from './opened.ts';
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

/**
 * A floor of the Catacombs. Its `id`, such as `F7` or `M7`, is what the XP one run of it gives
 * is saved under.
 */
export type Floor = Pick<FloorXp, 'floor' | 'masterMode'> & {
  readonly id: string;
  readonly name: string;
};

const FLOORS = [false, true].flatMap((masterMode) =>
  Array.from({ length: 7 }, (_, index): Floor => ({
    id: `${masterMode ? 'M' : 'F'}${index + 1}`,
    name: `${masterMode ? 'Master Mode' : 'Floor'} ${toRoman(index + 1)}`,
    floor: index + 1,
    masterMode,
  })),
);

/** The floors a page lists below its {@link CURVE_ROWS}: all of them for Catacombs, else none. */
const floorsOn = ({ id }: LevelPage) => (id === 'catacombs' ? FLOORS : []);

/** A level page on screen. The player's XP is the state's, so every copy shows the same. */
export type LevelScreen = {
  readonly kind: 'levels';
  readonly page: LevelPage;
  /** The selected row: a slayer's tier, or one of {@link CURVE_ROWS} or of the floors below. */
  readonly cursor: number;
  /** How many lines down the floors are scrolled, as the last frame drew them. */
  readonly scroll: number;
  /** The level picked to reach. Without one, or once the XP reaches it, it is the next level. */
  readonly reach?: number | undefined;
  /** The number of a curve's selected row, or a slayer's XP, while the player types it. */
  readonly field?: NumberField | undefined;
};

/** The names the palette finds a page by. */
const namesOf = (page: LevelPage): readonly string[] =>
  page.kind === 'slayer'
    ? [page.id, slayerTitle(page.slayer), page.slayer.name]
    : [page.name];

/** How much of a name a query must hold to find its page, unless it is all of it. */
const MIN_LETTERS = 3;

/**
 * The pages a query finds, in any case: the one it `named` exactly, such as `wolf`, `wolf
 * slayer` or `sven packmaster`, and the others it is `part` of a name of, from the start of a
 * word and {@link MIN_LETTERS} long or more, such as `cata`, `sven pack` or all six slayers for
 * `slayer`.
 */
export function levelPagesFor(
  catalog: ItemCatalog,
  query: string,
): {
  readonly named: LevelPage | undefined;
  readonly part: readonly LevelPage[];
} {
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
  const named = pages.find((page) =>
    namesOf(page).some((name) => name.toLowerCase() === wanted),
  );
  const part =
    wanted.length < MIN_LETTERS
      ? []
      : pages.filter(
          (page) =>
            page !== named &&
            namesOf(page).some((name) =>
              ` ${name.toLowerCase()}`.includes(` ${wanted}`),
            ),
        );
  return { named, part };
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

/** The total XP the player has on a page, or gets from a run of a floor, 0 until they enter some. */
export const xpOn = (saved: SavedXp, { id }: { readonly id: string }) =>
  saved.get(id) ?? 0;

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

/** The floor a screen has selected, if any. */
const floorOn = ({ page, cursor }: LevelScreen): Floor | undefined =>
  floorsOn(page)[cursor - CURVE_ROWS.length];

/** What a number typed in the selected row is saved for: its floor, or else the page. */
export const typedFor = (screen: LevelScreen): LevelPage | Floor =>
  floorOn(screen) ?? screen.page;

/**
 * A page's floors, with the XP one run gives and how many runs of that floor alone the XP left
 * takes. The XP is what the player entered, or else the wiki's, before any bonus, and then
 * `isBase`. Both are undefined for a floor without either.
 */
export const floorRuns = (
  { floorXp }: ItemCatalog,
  page: LevelPage,
  saved: SavedXp,
  xpLeft: number,
) =>
  floorsOn(page).map((floor) => {
    const own = xpOn(saved, floor) || undefined;
    const base = floorXp.find(
      (each) =>
        each.floor === floor.floor && each.masterMode === floor.masterMode,
    );
    const xp = own ?? base?.baseXp;
    return {
      floor,
      xp,
      runs: xp && Math.ceil(xpLeft / xp),
      isBase: own === undefined,
    };
  });

/** The most the selected row's number field takes; a level has no limit until it is entered. */
export function fieldMax(
  catalog: ItemCatalog,
  screen: LevelScreen,
  xp: number,
): number | undefined {
  if (screen.page.kind === 'slayer' || floorOn(screen)) {
    return MAX_XP;
  }
  return CURVE_ROWS[screen.cursor] === 'xp'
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
  scroll: 0,
});

/** How many rows a level page's cursor moves over. */
export const levelRows = ({ page }: LevelScreen) =>
  page.kind === 'slayer'
    ? page.slayer.tiers.length
    : CURVE_ROWS.length + floorsOn(page).length;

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

/** A level page's screen, and the XP to save, after a change. */
type Changed = { readonly screen: LevelScreen; readonly xp: number };

/**
 * Puts a number in the selected row, typed there or stepped to: the total XP on a slayer's
 * page, as the game's slayer menu shows it, and on a curve's a level or the XP into the level
 * the player is at, as the Catacombs menu shows them. A level the curve has no room for
 * becomes the nearest one it has, and for Reach one the player is past the next. Changing the
 * level the player is at keeps the XP into it, up to all but one of what that level needs. On a
 * floor it is the XP one run gives.
 *
 * @param xp - The page's total XP.
 * @returns The XP to save for what the number was {@link typedFor}.
 */
export function enter(
  catalog: ItemCatalog,
  screen: LevelScreen,
  xp: number,
  value: number,
): Changed {
  if (screen.page.kind === 'slayer' || floorOn(screen)) {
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

/**
 * Left or right on a level page: a slayer's level to reach, or the level a curve's row holds.
 * The XP it answers is the page's total.
 */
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
