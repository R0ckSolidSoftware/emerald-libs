export const RARITIES = [
  'COMMON',
  'UNCOMMON',
  'RARE',
  'EPIC',
  'LEGENDARY',
  'MYTHIC',
  'DIVINE',
  'SPECIAL',
  'VERY_SPECIAL',
  'ULTIMATE',
  'ADMIN',
  'UNKNOWN',
] as const;
export type Rarity = (typeof RARITIES)[number];
