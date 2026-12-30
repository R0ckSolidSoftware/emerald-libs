// What emerald calls the things that level, for the commands and the interactive mode alike.
import type { SlayerRecord } from '@r0cksolid/emerald-core';

/** A slayer as the game's requirements name it, such as `Zombie Slayer`. */
export const slayerTitle = ({ id }: Pick<SlayerRecord, 'id'>) =>
  `${id.charAt(0).toUpperCase()}${id.slice(1)} Slayer`;

/**
 * Catacombs and the five dungeon classes, which all level on the Catacombs curve, by their
 * lower case.
 */
export const CURVE_NAMES: ReadonlyMap<string, string> = new Map(
  ['Catacombs', 'Healer', 'Mage', 'Berserk', 'Archer', 'Tank'].map((name) => [
    name.toLowerCase(),
    name,
  ]),
);
