import { Type, type Static } from 'typebox';
import type { Cost, Item, Rarity } from './model.ts';

/** The fields every family tag carries. */
const familyTagProperties = {
  key: Type.String({ minLength: 1 }),
  base: Type.String({ minLength: 1 }),
  order: Type.Integer({ minimum: 0 }),
};

/**
 * Which family an item belongs to, and where it sorts within it. Search and uses group
 * pets, minions and enchanted books; anything else stays individual.
 *
 * @remarks
 * `key` is stable across imports (`pet:BEE`, `minion:ACACIA`, `book:AIMING`). `base` is
 * the shared name a label starts with. `order` is the variant: the rarity index (0
 * Common to 5 Mythic) for a pet, the tier for a minion, the level for an enchanted book.
 * A book also keeps its `level` as its lore writes it, which is a Roman numeral except
 * for `SCUBA` above level 1 ("Scuba 2").
 */
export const FamilyTagSchema = Type.Union([
  Type.Object(
    { kind: Type.Enum(['pet', 'minion']), ...familyTagProperties },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Literal('book'),
      ...familyTagProperties,
      level: Type.String({ minLength: 1 }),
    },
    { additionalProperties: false },
  ),
]);
export type FamilyTag = Static<typeof FamilyTagSchema>;

/** The fields family membership is decided from. */
export type FamilyEvidence = Pick<
  Item,
  'id' | 'displayName' | 'rarity' | 'lore' | 'petType'
>;

/** Pet rarities by id suffix: `BEE;0` is Common, `BEE;5` is Mythic. */
const PET_RARITIES = [
  'COMMON',
  'UNCOMMON',
  'RARE',
  'EPIC',
  'LEGENDARY',
  'MYTHIC',
] as const satisfies readonly Rarity[];

/** A pet or book id: its base, then the variant, such as `BEE;4` or `AIMING;5`. */
const VARIANT_ID = /^([A-Z0-9_]+);([0-9]+)$/;
/** A minion id: its base, then the tier, such as `ACACIA_GENERATOR_12`. */
const MINION_ID = /^([A-Z0-9_]+)_GENERATOR_([0-9]+)$/;
/** A minion name: the shared base, then the tier as a numeral, such as `Acacia Minion XII`. */
const MINION_NAME = /^(.+ Minion) ([IVXLCDM]+)$/;
/** A book's name line: the enchantment, then its level, such as `Dragon Tracer V`. */
const BOOK_LINE = /^(.+) ([IVXLCDM]+|[0-9]+)$/;

/** A levelled enchanted book's in-game name, read from its lore, and its id's parts. */
export type BookName = {
  /** The id before the `;`, such as `AIMING`. */
  enchantment: string;
  /** The level the id gives, such as 5 for `AIMING;5`. */
  order: number;
  /** The whole line, such as `Dragon Tracer V`. */
  line: string;
  /** The enchantment without its level, such as `Dragon Tracer`. */
  name: string;
  /** The level as the lore writes it, such as `V`, or `2` for `Scuba 2`. */
  level: string;
};

/**
 * Tells whether an item is a levelled enchanted book: named "Enchanted Book", with an
 * id that ends in its level, such as `AIMING;5`. The generic `ENCHANTED_BOOK` is not.
 *
 * @param item - The item's identifying fields.
 */
export function isLevelledBook({
  id,
  displayName,
}: Pick<Item, 'id' | 'displayName'>): boolean {
  return displayName === 'Enchanted Book' && VARIANT_ID.test(id);
}

/**
 * Reads a levelled enchanted book's name from its lore.
 *
 * @remarks
 * A book's display name is only "Enchanted Book", and its id is no in-game name
 * (`AIMING` is Dragon Tracer). The lore opens with "Combinable in Anvil", a blank line,
 * then the name and level.
 *
 * @param item - The item's identifying fields and lore.
 * @returns The name, or `undefined` when the item is no {@link isLevelledBook} or its
 * lore breaks that layout.
 */
export function bookName(item: FamilyEvidence): BookName | undefined {
  if (!isLevelledBook(item)) return undefined;
  const [, enchantment, suffix] = VARIANT_ID.exec(item.id) ?? [];
  const [anvil, blank, line = ''] = item.lore;
  const [, name, level] = BOOK_LINE.exec(line) ?? [];
  if (
    !enchantment ||
    anvil !== 'Combinable in Anvil' ||
    blank !== '' ||
    !name ||
    !level
  )
    return undefined;
  return { enchantment, order: Number(suffix), line, name, level };
}

/** Roman numeral steps, largest first, subtractive pairs included. */
const NUMERALS = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
] as const;

/**
 * Reads a canonical Roman numeral.
 *
 * @param numeral - The numeral, such as `XII`.
 * @returns Its value, or `undefined` when it isn't canonical, such as `IIX`.
 */
export function fromRoman(numeral: string): number | undefined {
  let rest = numeral;
  let value = 0;
  for (const [step, symbol] of NUMERALS) {
    while (rest.startsWith(symbol)) {
      value += step;
      rest = rest.slice(symbol.length);
    }
  }
  return value > 0 && toRoman(value) === numeral ? value : undefined;
}

/**
 * Writes a positive integer as a Roman numeral.
 *
 * @param value - The number, at least 1.
 * @returns The numeral in canonical form, such as `XII`.
 */
function toRoman(value: number): string {
  let rest = value;
  return NUMERALS.map(([step, numeral]) => {
    const times = Math.floor(rest / step);
    rest -= times * step;
    return numeral.repeat(times);
  }).join('');
}

/**
 * Classifies one item on its own evidence, before {@link familyTags} checks it against
 * the rest of its family.
 *
 * @remarks
 * A pet needs the importer's `petType`, which the source's name and NBT both vouch for;
 * a `;n` suffix alone proves nothing, since enchanted books, runes and potions use it
 * too. A minion needs its `_GENERATOR_<n>` id and its `<X> Minion <numeral>` name to
 * name the same tier. A book needs the lore layout {@link bookName} reads.
 *
 * @param item - The item's identifying fields.
 * @returns The item's tag, or `undefined` when any check fails.
 */
export function tagOf(item: FamilyEvidence): FamilyTag | undefined {
  const { id, displayName, rarity, petType } = item;
  const book = bookName(item);
  if (book) {
    const { enchantment, name, order, level } = book;
    return {
      kind: 'book',
      key: `book:${enchantment}`,
      base: name,
      order,
      level,
    };
  }
  if (petType !== undefined) {
    const [, base, suffix] = VARIANT_ID.exec(id) ?? [];
    const order = Number(suffix);
    if (base !== petType || PET_RARITIES[order] !== rarity) return undefined;
    return { kind: 'pet', key: `pet:${petType}`, base: displayName, order };
  }
  const [, base, tierText] = MINION_ID.exec(id) ?? [];
  if (base === undefined) return undefined;
  const [, name, numeral] = MINION_NAME.exec(displayName) ?? [];
  const tier = Number(tierText);
  if (name === undefined || tier < 1 || toRoman(tier) !== numeral)
    return undefined;
  return { kind: 'minion', key: `minion:${base}`, base: name, order: tier };
}

/**
 * Tags every item that belongs to a recognized pet, minion or enchanted book family.
 *
 * @remarks
 * Membership is a property of the corpus, not of a query: a family needs at least two
 * members here, and a family whose members disagree on the base name or repeat a
 * variant is left out whole. Whether a family groups in a result still depends on how
 * many of its members that result includes.
 *
 * @param items - Every item of the snapshot.
 * @returns The tag of each member, by item id. Items absent from it stay individual.
 */
export function familyTags(
  items: readonly FamilyEvidence[],
): ReadonlyMap<string, FamilyTag> {
  const families = new Map<string, { id: string; tag: FamilyTag }[]>();
  for (const item of items) {
    const tag = tagOf(item);
    if (!tag) continue;
    const members = families.get(tag.key) ?? [];
    members.push({ id: item.id, tag });
    families.set(tag.key, members);
  }
  return new Map(
    [...families.values()]
      .filter(
        (members) =>
          members.length >= 2 &&
          new Set(members.map(({ tag }) => tag.base)).size === 1 &&
          new Set(members.map(({ tag }) => tag.order)).size === members.length,
      )
      .flat()
      .map(({ id, tag }) => [id, tag]),
  );
}

/**
 * Finds the earlier tier a recipe upgrades: an item cost in the output's family at a
 * lower order, such as a lower pet rarity, minion tier or book level.
 *
 * @param recipe - A recipe's output and costs.
 * @param familyOf - Looks up an item's family, such as from the snapshot.
 * @returns The id of the first such item cost, or none when the output belongs to no
 * family or no cost is an earlier tier of it.
 */
export function earlierTierInputOf(
  recipe: { output: string; costs: readonly Cost[] },
  familyOf: (id: string) => FamilyTag | undefined,
): string | undefined {
  const family = familyOf(recipe.output);
  if (family === undefined) return undefined;
  return recipe.costs
    .flatMap((cost) => (cost.kind === 'item' ? [cost.id] : []))
    .find((id) => {
      const tag = familyOf(id);
      return tag?.key === family.key && tag.order < family.order;
    });
}

/**
 * Finds the pet a Kat recipe upgrades, so a pet's Kat chain can be walked down by it.
 *
 * @param recipe - A Kat recipe's output and costs.
 * @param familyOf - Looks up an item's family, such as from the snapshot.
 * @returns The id of the recipe's item cost in the output's pet family at a lower rarity
 * (see {@link earlierTierInputOf}), or none when the output belongs to no pet family. The
 * lower rarity keeps a walk finite.
 */
export function petInputOf(
  recipe: { output: string; costs: readonly Cost[] },
  familyOf: (id: string) => FamilyTag | undefined,
): string | undefined {
  return familyOf(recipe.output)?.kind === 'pet'
    ? earlierTierInputOf(recipe, familyOf)
    : undefined;
}

/**
 * Describes which variants of a family are shown, never implying ones that are absent.
 * The family's name is its members' shared `base`.
 *
 * @param members - The tags of the members shown together, all of one family, in any
 * order; at least one.
 * @returns For pets how many rarities, such as `3 rarities`, since a row names the
 * rarities themselves in its rarity column; for minions the tiers, consecutive ones as
 * a run and every gap splitting it, such as `I – III, V`; for books the levels as the
 * lore writes them, run the same way, such as `I – V` or `I – II, V`.
 */
export function familyVariants(members: readonly FamilyTag[]): string {
  const [first] = members;
  if (!first) return '';
  if (first.kind === 'pet')
    return members.length === 1 ? '1 rarity' : `${members.length} rarities`;
  const orders = members.map((tag) => tag.order).toSorted((a, b) => a - b);
  // Consecutive variants form one run; each gap starts a new one.
  const runs: { from: number; to: number }[] = [];
  for (const order of orders) {
    const run = runs.at(-1);
    if (run && run.to === order - 1) run.to = order;
    else runs.push({ from: order, to: order });
  }
  if (first.kind === 'book') {
    const levels = new Map(
      members.flatMap((tag) =>
        tag.kind === 'book' ? [[tag.order, tag.level] as const] : [],
      ),
    );
    return runs
      .map(({ from, to }) =>
        from === to
          ? levels.get(from)
          : `${levels.get(from)} – ${levels.get(to)}`,
      )
      .join(', ');
  }
  return runs
    .map(({ from, to }) =>
      from === to ? toRoman(from) : `${toRoman(from)} – ${toRoman(to)}`,
    )
    .join(', ');
}

/** The fewest characters, besides the variant word, that a variant query needs. */
const MIN_BASE_LETTERS = 3;

/** A variant named in a query, and the query without that word. */
export type VariantWord = {
  /** The rest of the query, which is matched against names as usual. */
  base: string;
  /** A pet's rarity, or a number: a minion's tier or a book's level. */
  kind: 'pet' | 'tier';
  /** The variant's `order`, as in {@link FamilyTag}. */
  order: number;
};

/**
 * Reads one word of a query as a variant, if it can only be one.
 *
 * @param word - One lower-case word of the query.
 * @param maxTier - The highest tier or level worth naming.
 * @returns The variant the word names, or `undefined`.
 */
function variantOf(
  word: string,
  maxTier: number,
): Omit<VariantWord, 'base'> | undefined {
  if (word.length >= 3) {
    const order = PET_RARITIES.findIndex((rarity) =>
      rarity.toLowerCase().startsWith(word),
    );
    if (order !== -1) return { kind: 'pet', order };
  }
  const tier = /^[0-9]+$/.test(word)
    ? Number(word)
    : Array.from({ length: maxTier }, (_, index) => index + 1).find(
        (candidate) => toRoman(candidate).toLowerCase() === word,
      );
  // One letter is a numeral only as V or X; I, L, C, D and M are far more often words.
  const numeralTooShort = /^[a-z]$/.test(word) && !['v', 'x'].includes(word);
  if (tier === undefined || tier < 1 || tier > maxTier || numeralTooShort)
    return undefined;
  return { kind: 'tier', order: tier };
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
export function parseVariantWord(
  query: string,
  maxTier: number,
): VariantWord | undefined {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.flatMap((word, index) => {
    const variant = variantOf(word, maxTier);
    return variant ? [{ index, variant }] : [];
  });
  const [only, ...others] = found;
  if (!only || others.length > 0) return undefined;
  const rest = words.filter((_, index) => index !== only.index);
  // A letter or two matches nearly every family, so it would open them all.
  if (rest.join('').length < MIN_BASE_LETTERS) return undefined;
  return { base: rest.join(' '), ...only.variant };
}
