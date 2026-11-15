import { Type, type Static } from 'typebox';
import type { ItemCatalog } from './catalog.ts';
import type { ItemDetails } from './details.ts';
import type { Item } from './model.ts';
import {
  StatColourSchema,
  packStatSymbols,
  type StatColour,
  type StatLook,
} from './stats.ts';

/**
 * One character: one UTF-16 unit, or a surrogate pair for a character beyond the Basic
 * Multilingual Plane, such as 🦴 U+1F9B4.
 */
const CharacterSchema = Type.String({
  // A pair first: without the `u` flag `[\s\S]` matches one unit; with it, one code point.
  pattern: '^(?:[\\uD800-\\uDBFF][\\uDC00-\\uDFFF]|[\\s\\S])$',
});

/** The asset id of a finished `-glyph.png`. */
const GlyphAssetIdSchema = Type.String({ pattern: '^[0-9a-f]{64}$' });

/**
 * The game font's glyphs: each symbol the page draws as Minecraft does, mapped to the asset
 * id of its finished `-glyph.png`.
 *
 * @remarks
 * The table holds every symbol of the pack's font, its private-use characters from U+E000
 * to U+F8FF and the tick and cross on the same sheets, and each other symbol that item text
 * uses and the game draws from its own font sheets or GNU Unifont. A key is one code point.
 */
export const GlyphTableSchema = Type.Record(
  CharacterSchema,
  GlyphAssetIdSchema,
  { additionalProperties: false },
);
export type GlyphTable = Static<typeof GlyphTableSchema>;

/** The digits the game writes a stack count with, in order. */
export const DIGITS = [
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
] as const;
/** One of {@link DIGITS}. */
export type Digit = (typeof DIGITS)[number];

/**
 * The game font's digits: each of {@link DIGITS} mapped to the asset id of its finished
 * `-glyph.png`, which a page draws a stack count with.
 *
 * @remarks
 * It is a table of its own, apart from {@link GlyphTableSchema}, because item text keeps
 * its digits as text: a page that replaced every character of the glyph table would
 * otherwise draw every number in lore in pixels. Every digit is present.
 */
export const DigitTableSchema = Type.Record(
  Type.Enum(DIGITS),
  GlyphAssetIdSchema,
  { additionalProperties: false },
);
export type DigitTable = Static<typeof DigitTableSchema>;

/**
 * One glyph as a page draws it: its `-glyph.png`'s asset id, and the PNG's width and height
 * in pixels.
 *
 * @remarks
 * The sizes are read from each PNG when the catalogue loads, not stored in the snapshot.
 * Glyph PNGs differ in size, as the game's glyphs do: a pack glyph is 14×14, while ❤ is
 * 16×18.
 */
export const GlyphSchema = Type.Object(
  {
    assetId: GlyphAssetIdSchema,
    width: Type.Integer({ minimum: 1 }),
    height: Type.Integer({ minimum: 1 }),
  },
  { additionalProperties: false },
);
export type Glyph = Static<typeof GlyphSchema>;

/**
 * The game font's digits as a page draws a stack count with them: each of {@link DIGITS}
 * with its `-glyph.png`'s asset id and size, as {@link GlyphSchema} gives them. Every digit
 * is present.
 */
export const DigitGlyphsSchema = Type.Record(Type.Enum(DIGITS), GlyphSchema, {
  additionalProperties: false,
});
export type DigitGlyphs = Static<typeof DigitGlyphsSchema>;

/**
 * One glyph as an item's page draws it: the catalogue's {@link GlyphSchema}, and the stat
 * colour it takes in item text when the stats that name it with a colour all give the
 * same one; see {@link itemGlyphs}.
 */
export const ItemGlyphSchema = Type.Object(
  { ...GlyphSchema.properties, colour: Type.Optional(StatColourSchema) },
  { additionalProperties: false },
);

/** Glyphs by character, each with its PNG's size and any colour; see {@link ItemGlyphSchema}. */
export const ItemGlyphsSchema = Type.Record(CharacterSchema, ItemGlyphSchema, {
  additionalProperties: false,
});
export type ItemGlyphs = Static<typeof ItemGlyphsSchema>;

/**
 * Picks the glyphs an item's page draws, so its answer carries them, each with its stat
 * colour.
 *
 * @remarks
 * A glyph's colour is the one colour that the stats naming it with a colour give. A glyph
 * that stats of different colours share, or that no stat names with a colour, such as a
 * mob-type mark, has none. A stat row's leading glyph takes its own stat's colour instead,
 * so the two differ only for a glyph whose stats disagree.
 *
 * The text is read twice: as written, for the lore the page shows as the game does, and
 * with old stat symbols redrawn as pack glyphs, as the details read it.
 *
 * @param item - The item; its display name and lore are its text.
 * @param details - The item's details; each stat's glyph is drawn beside its name.
 * @param catalog - The catalogue's glyphs, by character, and its stat table.
 * @returns The entries of the catalogue's glyphs for every character either reading of the
 * text contains and every stat glyph, each with its colour when it has one.
 */
export function itemGlyphs(
  item: Pick<Item, 'displayName' | 'lore'>,
  details: Pick<ItemDetails, 'stats'>,
  { glyphs, stats }: Pick<ItemCatalog, 'glyphs' | 'stats'>,
): ItemGlyphs {
  const used = new Set([
    ...[
      item.displayName,
      ...item.lore,
      ...packStatSymbols(item.lore, stats),
    ].flatMap((text) => [...text]),
    ...details.stats.flatMap(({ glyph }) => glyph ?? []),
  ]);
  const looks = Object.values(stats);
  return Object.fromEntries(
    Object.entries(glyphs)
      .filter(([char]) => used.has(char))
      .map(([char, glyph]) => {
        const colour = glyphColour(char, looks);
        return [char, colour === undefined ? glyph : { ...glyph, colour }];
      }),
  );
}

/**
 * Reads one glyph's colour from the stat table.
 *
 * @param char - The glyph's character.
 * @param looks - Every stat's look, from the stat table.
 * @returns The colour every stat that names the glyph with a colour gives, or `undefined`
 * when they disagree or there are none.
 */
function glyphColour(
  char: string,
  looks: readonly StatLook[],
): StatColour | undefined {
  const [colour, ...others] = new Set(
    looks.flatMap(({ glyph, colour }) =>
      glyph === char && colour !== undefined ? [colour] : [],
    ),
  );
  return others.length === 0 ? colour : undefined;
}
