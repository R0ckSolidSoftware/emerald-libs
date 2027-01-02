import { toRoman, writeLevel } from '../../shared/level-style.ts'
import type { LevelStyle } from '../../shared/level-style.ts'
import type { Rarity } from '../../shared/rarities.ts'
import type { FamilyTag } from '../../shared/schema.ts'

/** Pet rarities by id suffix: `BEE;0` is Common, `BEE;5` is Mythic. */
export const PET_RARITIES = [
  'COMMON',
  'UNCOMMON',
  'RARE',
  'EPIC',
  'LEGENDARY',
  'MYTHIC',
] as const satisfies ReadonlyArray<Rarity>

/**
 * Describes which variants of a family are shown, never implying ones that are absent.
 * The family's name is its members' shared `base`.
 *
 * @param members - The tags of the members shown together, all of one family, in any
 * order; at least one.
 * @param style - How to write tiers and levels; pass `levelStyle()`.
 * @returns For pets how many rarities, such as `3 rarities`, since a row names the
 * rarities themselves in its rarity column; for minions and books the tiers or levels,
 * consecutive ones as a run and every gap splitting it, such as `I – III, V`, or
 * `1 – 3, 5` in the `number` style.
 */
export function familyVariants(members: ReadonlyArray<FamilyTag>, style: LevelStyle): string {
  const [first] = members
  if (!first) {
    return ''
  }
  if (first.kind === 'pet') {
    return members.length === 1 ? '1 rarity' : `${members.length} rarities`
  }
  const orders = members.map((tag) => tag.order).toSorted((a, b) => a - b)
  // Consecutive variants form one run; each gap starts a new one.
  const runs: Array<{ from: number; to: number }> = []
  for (const order of orders) {
    const run = runs.at(-1)
    if (run && run.to === order - 1) {
      run.to = order
    } else {
      runs.push({ from: order, to: order })
    }
  }
  const write = (order: number) => writeLevel(order, style)
  return runs.map(({ from, to }) => (from === to ? write(from) : `${write(from)} – ${write(to)}`)).join(', ')
}

/** The fewest characters, besides the variant word, that a variant query needs. */
const MIN_BASE_LETTERS = 3

/** A variant named in a query, and the query without that word. */
export type VariantWord = {
  /** The rest of the query, which is matched against names as usual. */
  base: string
  /** A pet's rarity, or a number: a minion's tier or a book's level. */
  kind: 'pet' | 'tier'
  /** The variant's `order`, as in {@link FamilyTag}. */
  order: number
}

/**
 * Reads one word of a query as a variant, if it can only be one.
 *
 * @param word - One lower-case word of the query.
 * @param maxTier - The highest tier or level worth naming.
 * @returns The variant the word names, or `undefined`.
 */
function variantOf(word: string, maxTier: number): Omit<VariantWord, 'base'> | undefined {
  if (word.length >= 3) {
    const order = PET_RARITIES.findIndex((rarity) => rarity.toLowerCase().startsWith(word))
    if (order !== -1) {
      return { kind: 'pet', order }
    }
  }
  const tier = /^[0-9]+$/.test(word)
    ? Number(word)
    : Array.from({ length: maxTier }, (_, index) => index + 1).find(
        (candidate) => toRoman(candidate).toLowerCase() === word,
      )
  // One letter is a numeral only as V or X; I, L, C, D and M are far more often words.
  const numeralTooShort = /^[a-z]$/.test(word) && !['v', 'x'].includes(word)
  if (tier === undefined || tier < 1 || tier > maxTier || numeralTooShort) {
    return undefined
  }
  return { kind: 'tier', order: tier }
}

/**
 * Finds the one word of a query that names a pet rarity, or a minion tier or book level,
 * such as the `leg` in `leg bee`, the `3` in `mithril 3` or the `7` in `sharpness 7`.
 *
 * @remarks
 * A pet rarity is its name or a prefix of at least three letters; a tier or level is a
 * number, or a Roman numeral from 1 to `maxTier`. A query with no such word, several
 * of them, or fewer than three other letters names no variant.
 *
 * @param query - What the user typed. Case and surrounding whitespace are ignored;
 * words split on whitespace only, so callers normalise other separators first.
 * @param maxTier - The highest tier or level worth naming, so that `13` or `mix` is a word.
 * @returns The variant and the rest of the query, or `undefined`.
 */
export function parseVariantWord(query: string, maxTier: number): VariantWord | undefined {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const found = words.flatMap((word, index) => {
    const variant = variantOf(word, maxTier)
    return variant ? [{ index, variant }] : []
  })
  const [only, ...others] = found
  if (!only || others.length > 0) {
    return undefined
  }
  const rest = words.filter((_, index) => index !== only.index)
  // A letter or two matches nearly every family, so it would open them all.
  if (rest.join('').length < MIN_BASE_LETTERS) {
    return undefined
  }
  return { base: rest.join(' '), ...only.variant }
}
