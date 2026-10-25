/**
 * Reads one JSON file under the client jar's `assets/minecraft/`.
 *
 * @param path - Such as `items/diamond.json` or `models/item/diamond.json`.
 * @returns The parsed file, or `undefined` when the jar has none.
 */
export type JarJson = (path: string) => unknown;

/** Where a layer's tint comes from: the item's own data, or a colour the jar fixes. */
export type LayerTint =
  | { kind: 'dye'; default: string }
  | { kind: 'potion'; default: string }
  | { kind: 'fixed'; color: string };

/**
 * The colour the jar's `grass` tint gives an item: temperature 0.5 and downfall 1.0 pick
 * pixel (127, 127) of `textures/colormap/grass.png`, read from the 26.3 jar.
 */
const GRASS_ITEM_COLOR = '#7cbd6b';

/** The jar's leather colour, for a `dye` tint that names no default. */
const DEFAULT_DYE = -6265536;

/** The jar's water colour, for a `potion` tint that names no default. */
const DEFAULT_POTION = -13083194;

/**
 * Narrows parsed JSON to an object.
 *
 * @param value - Any parsed JSON.
 * @returns Whether it is a plain object.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Drops the `minecraft:` namespace, which the jar writes on some names and not others.
 *
 * @param name - A model, texture, or type name.
 * @returns The name without the namespace.
 */
export const local = (name: string) => name.replace(/^minecraft:/, '');

/**
 * Writes a colour the game stores as an integer, such as a tint default or a leather dye.
 *
 * @param value - Such as `-6265536`; any alpha bits are ignored.
 * @returns The RGB part as `#rrggbb`.
 */
export const colorOf = (value: number) =>
  `#${(value & 0xffffff).toString(16).padStart(6, '0')}`;

/**
 * Reads one entry of a model's `tints` list.
 *
 * @param tint - The entry.
 * @returns Where the tint comes from, or `undefined` for an unsupported tint kind.
 */
export function tintOf(tint: unknown): LayerTint | undefined {
  if (!isRecord(tint) || typeof tint.type !== 'string') return undefined;
  const fallback = typeof tint.default === 'number' ? tint.default : undefined;
  switch (local(tint.type)) {
    case 'dye':
      return { kind: 'dye', default: colorOf(fallback ?? DEFAULT_DYE) };
    case 'potion':
      return { kind: 'potion', default: colorOf(fallback ?? DEFAULT_POTION) };
    case 'grass':
      return { kind: 'fixed', color: GRASS_ITEM_COLOR };
    case 'constant':
      return typeof tint.value === 'number'
        ? { kind: 'fixed', color: colorOf(tint.value) }
        : undefined;
    default:
      return undefined;
  }
}
