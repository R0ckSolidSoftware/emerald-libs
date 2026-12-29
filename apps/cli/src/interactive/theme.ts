// How the interactive mode looks: GitHub Dimmed for the interface, and the game's own colours
// for what the game colours, softened just enough to sit on the dimmed canvas. The colours
// are data; the adapter supplies the Paint that turns them into terminal text.
import type { Rarity } from '@r0cksolid/emerald-core';

/** A colour as `#rrggbb`. */
export type Colour = `#${string}`;

/** How a run of text is drawn. */
export type Style = {
  readonly fg?: Colour;
  readonly bg?: Colour;
  readonly bold?: boolean;
  readonly strikethrough?: boolean;
};

/**
 * Text drawing the view needs, which the adapter implements with the terminal library
 * (ADR 0002). Widths are in terminal columns and ignore escape sequences.
 */
export type Paint = {
  /**
   * Draws text in a style, closing only what it opens, so a line's background survives
   * inline styling.
   */
  readonly style: (text: string, style: Style) => string;
  /** Reopens a background after text that closed its own. */
  readonly background: (colour: Colour) => string;
  /**
   * Text cut or padded to exactly `width` columns on a background that holds across the
   * whole line, even past a reset inside it, such as the one truncation leaves.
   */
  readonly line: (text: string, width: number, colour: Colour) => string;
  readonly width: (text: string) => number;
  /** Cuts text to at most `width` columns, ending a cut one with `…`. */
  readonly truncate: (text: string, width: number) => string;
  /** Wraps text to lines of at most `width` columns, keeping styles across breaks. */
  readonly wrap: (text: string, width: number) => readonly string[];
  /** Draws `top`, `topWidth` columns wide, over `base` from column `column`. */
  readonly overlay: (
    base: string,
    top: string,
    column: number,
    topWidth: number,
    width: number,
  ) => string;
};

/** GitHub Dimmed's colours, by Primer role. */
export const colours = {
  /** Surfaces: the page, a raised panel or overlay, an inset field, a selected row. */
  canvas: '#22272e',
  overlay: '#2d333b',
  inset: '#1c2128',
  selection: '#2e3d52',
  /** Text: body, secondary, faint, and the brightest for titles. */
  fg: '#adbac7',
  muted: '#768390',
  subtle: '#545d68',
  bright: '#cdd9e5',
  border: '#444c56',
  accent: '#539bf5',
  success: '#57ab5a',
  attention: '#c69026',
  danger: '#e5534b',
} as const satisfies Record<string, Colour>;
export type Surface = (typeof colours)[keyof typeof colours];

/**
 * The game's chat colours (`§` codes) the interface uses, softened for the dimmed canvas;
 * `§0` and `§1` would vanish on it, so they are lifted.
 */
const game = {
  darkRed: '#d04a4a',
  darkPurple: '#b85fbf',
  gold: '#e9a83a',
  gray: '#adbac7',
  blue: '#6e8bff',
  green: '#62d462',
  aqua: '#5fd7d7',
  red: '#ef6a6a',
  lightPurple: '#ec78ec',
  yellow: '#ecd96a',
  white: '#e6edf3',
} as const satisfies Record<string, Colour>;

/** Each rarity's colour, as the game draws its name. */
const RARITY: Readonly<Record<Rarity, Colour>> = {
  COMMON: game.white,
  UNCOMMON: game.green,
  RARE: game.blue,
  EPIC: game.darkPurple,
  LEGENDARY: game.gold,
  MYTHIC: game.lightPurple,
  DIVINE: game.aqua,
  SPECIAL: game.red,
  VERY_SPECIAL: game.red,
  ULTIMATE: game.darkRed,
  ADMIN: game.darkRed,
  UNKNOWN: game.gray,
};

/**
 * The colours that tell a Greenhouse layout's plant kinds apart, by the kind's place in
 * its legend. Letters carry the meaning; colour only helps the eye, so they may repeat.
 */
const PLANT_KINDS: readonly Colour[] = [
  game.green,
  game.aqua,
  game.gold,
  game.lightPurple,
  game.blue,
  game.red,
];

/** Text styles by meaning, drawn with a Paint. */
export function themed(paint: Paint) {
  const as = (style: Style) => (text: string) => paint.style(text, style);
  return {
    text: as({ fg: colours.fg }),
    muted: as({ fg: colours.muted }),
    subtle: as({ fg: colours.subtle }),
    title: as({ fg: colours.bright, bold: true }),
    heading: as({ fg: colours.accent, bold: true }),
    accent: as({ fg: colours.accent }),
    success: as({ fg: colours.success }),
    warning: as({ fg: colours.attention }),
    danger: as({ fg: colours.danger }),
    border: as({ fg: colours.border }),
    /** Done text: faint and struck through. */
    struck: as({ fg: colours.subtle, strikethrough: true }),
    /** A key in a hint line, such as `esc`. */
    key: as({ fg: colours.bright, bg: colours.overlay }),
    /** Coins, in the game's gold. */
    coins: as({ fg: game.gold }),
    /** An unlock requirement, in the game's red, as its lore writes "Requires". */
    requirement: as({ fg: game.red }),
    /** A way's tag, such as `upgrade` or `during Bingo`. */
    tag: as({ fg: game.yellow }),
    /** A Greenhouse plant's letters, in the colour of its kind's place in the legend. */
    plant: (text: string, kind: number) =>
      paint.style(text, {
        fg: PLANT_KINDS[kind % PLANT_KINDS.length] ?? colours.fg,
        bold: true,
      }),
    /** An item's name in its rarity's colour, bold for a title. */
    rarity: (text: string, rarity: Rarity, bold = false) =>
      paint.style(text, { fg: RARITY[rarity], bold }),
  };
}
export type Theme = ReturnType<typeof themed>;
