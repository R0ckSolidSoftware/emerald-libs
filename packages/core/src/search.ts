import { isStarred, numberedName, summarize } from './category.ts';
import type { ItemCategory } from './category.ts';
import { familyTags, parseVariantWord } from './family.ts';
import type { VariantWord } from './family.ts';
import type { LevelStyle } from './shared/level-style.ts';
import type { Item } from './model.ts';
import type { Rarity } from './shared/rarities.ts';
import type { SearchPage, SearchRow } from './search-schema.ts';
import type { FamilyTag, ItemSummary } from './summary.ts';

/**
 * What a search keeps, before ranking and paging. Each list keeps an item matching any
 * of its values; an item must pass both lists. A list left out, or empty, keeps every
 * item.
 */
export type SearchFilter = {
  /** The categories to keep. */
  readonly categories?: readonly ItemCategory[];
  /** The rarities to keep. */
  readonly rarities?: readonly Rarity[];
};

/** A run of what separates words: whitespace, underscores, and hyphens. */
const SEPARATORS = /[\s_-]+/g;

/** A straight or curly apostrophe; phones often type the curly one. */
const APOSTROPHES = /['’]/g;

/** What still needs either of the above once underscores are spaces: few names or ids do. */
const UNEVEN = /['’-]|[^\S ]|\s\s|^\s|\s$/;

/**
 * Puts a name, id or query in the form matching compares: lower case, without
 * apostrophes, with every run of separators made one space and none at either end, so
 * `Counter-Strike`, `counter  strike` and `COUNTER_STRIKE` all read `counter strike`.
 *
 * @remarks
 * Apostrophes are dropped rather than read as separators, so `Divan's Drill` reads
 * `divans drill` and matches that query, typed with or without the apostrophe, exactly.
 * As a separator it would read `divan s drill`, which neither query occurs in, and its
 * initials would gain a stray `s`. Ids spell possessives the same way (`GIANTS_SWORD`).
 */
function normalise(text: string): string {
  const spaced = text.toLowerCase().replaceAll('_', ' ');
  return UNEVEN.test(spaced)
    ? spaced.replaceAll(APOSTROPHES, '').replaceAll(SEPARATORS, ' ').trim()
    : spaced;
}

/** The words of a normalised text, which single spaces separate. */
const wordsOf = (value: string) => (value === '' ? [] : value.split(' '));

/**
 * What search and summaries derive from one item's name, id and lore: its summary, whose
 * name is in the game's spelling, without the icon that only a shown summary needs.
 */
export type SearchRecord = Omit<ItemSummary, 'icon'> & {
  /** The source display name, when the summary shows another. */
  readonly sourceName?: string;
  /** The shown name with its level in digits, when that differs. */
  readonly numberedName?: string;
  readonly family?: FamilyTag;
};

/**
 * Derives every item's search record, in the items' order. This reads every item's lore,
 * so the package build does it once for the snapshot it ships.
 */
export function searchRecords(items: readonly Item[]): SearchRecord[] {
  const families = familyTags(items);
  return items.map((item) => {
    const { icon: _icon, ...summary } = summarize(item);
    const { displayName } = summary;
    const numbered = numberedName(summary);
    const family = families.get(item.id);
    return {
      ...summary,
      ...(item.displayName !== displayName && { sourceName: item.displayName }),
      ...(numbered !== displayName && { numberedName: numbered }),
      ...(family && { family }),
    };
  });
}

/** What a summary shows beyond an item's record: how it writes levels, and its icon. */
export type SummaryStyle = {
  readonly levels: LevelStyle;
  /** Gives the icon of an item that has a record. */
  readonly iconOf: (id: string) => Item['icon'];
};

/** The name a summary shows, in a level style. */
export const shownName = (
  { displayName, numberedName }: SearchRecord,
  levels: LevelStyle,
) => (levels === 'number' ? (numberedName ?? displayName) : displayName);

/** An item's summary, without its family. */
export function summaryOf(
  record: SearchRecord,
  { levels, iconOf }: SummaryStyle,
): ItemSummary {
  const { id, rarity, category, badge, mobKind, mobTypes } = record;
  return {
    id,
    displayName: shownName(record, levels),
    rarity,
    icon: iconOf(id),
    category,
    ...(badge && { badge }),
    ...(mobKind && { mobKind }),
    ...(mobTypes && { mobTypes }),
  };
}

/** An item's search record, with its names and id normalised for matching. */
type Searchable = {
  readonly record: SearchRecord;
  /** The source display name. */
  readonly name: string;
  /**
   * The summary's display names in both level styles that differ from the source one: a
   * book's lore name, or an NPC or mob name without its suffix, whose exact match then
   * outranks a prefix match on the source name. Both styles are kept whatever the catalog's
   * style, since a source name holds at most the game's spelling (a book's holds neither),
   * and a variant word finds only a family member, and a lone "I" is never one.
   */
  readonly shown: readonly string[];
  readonly id: string;
};

/** Normalises a record's names and id for matching. */
function searchable(record: SearchRecord): Searchable {
  const { id, displayName, sourceName, numberedName } = record;
  const shown = sourceName === undefined ? [] : [normalise(displayName)];
  if (numberedName !== undefined && numberedName !== sourceName) {
    shown.push(normalise(numberedName));
  }
  return {
    record,
    name: normalise(sourceName ?? displayName),
    shown,
    id: normalise(id),
  };
}

/**
 * How many edits a misspelling of the query may hold: none under five characters, one
 * up to eight, and two from nine. A short query a couple of edits from a common word
 * would otherwise match it everywhere ("rod" is two edits from "of").
 *
 * @param query - The normalised query.
 * @returns The most edits a word may be from the query and still match.
 */
function editAllowance(query: string): number {
  if (query.length < 5) {
    return 0;
  }
  return query.length < 9 ? 1 : 2;
}

/**
 * Optimal string alignment distance: Levenshtein distance where swapping two adjacent
 * characters also counts as one edit, given up on as soon as it must exceed the limit.
 *
 * @param word - One word of an item's name.
 * @param query - The query to compare it with.
 * @param limit - The most edits worth measuring.
 * @returns The distance when it is at most `limit`, otherwise `Infinity`.
 */
function editDistanceWithin(
  word: string,
  query: string,
  limit: number,
): number {
  if (Math.abs(word.length - query.length) > limit) {
    return Infinity;
  }

  // Three rows are reused throughout, and characters are compared as UTF-16 code
  // units, the units `split('')` would give.
  const width = query.length + 1;
  let previous = new Int32Array(width);
  let next = new Int32Array(width);
  // Turning the empty prefix of the word into the first `j` query characters takes
  // `j` insertions.
  let row = new Int32Array(width);
  for (let j = 1; j < width; j++) {
    row[j] = j;
  }
  for (let i = 0; i < word.length; i++) {
    const wordChar = word.charCodeAt(i);
    // Emptying the first `i + 1` characters of the word takes `i + 1` deletions.
    next[0] = i + 1;
    let lowest = i + 1;
    for (let j = 0; j < query.length; j++) {
      const queryChar = query.charCodeAt(j);
      let cell = Math.min(
        (row[j + 1] ?? Infinity) + 1,
        (next[j] ?? Infinity) + 1,
        (row[j] ?? Infinity) + (wordChar === queryChar ? 0 : 1),
      );
      if (
        i > 0 &&
        j > 0 &&
        wordChar === query.charCodeAt(j - 1) &&
        word.charCodeAt(i - 1) === queryChar
      ) {
        cell = Math.min(cell, (previous[j - 1] ?? Infinity) + 1);
      }
      next[j + 1] = cell;
      if (cell < lowest) {
        lowest = cell;
      }
    }
    // A swap reads two rows back, but never below the row between, so a row whose
    // every cell exceeds the limit still means the distance does.
    if (lowest > limit) {
      return Infinity;
    }
    const spare = previous;
    previous = row;
    row = next;
    next = spare;
  }

  const distance = row[query.length] ?? Infinity;
  return distance <= limit ? distance : Infinity;
}

/** Penalty steps per edit; the shared start only orders words with equal edits. */
const EDIT_STEP = 64;

/**
 * Measures how far a word is from being the query as a misspelling.
 *
 * @remarks
 * Edits decide first. Among words equally many edits away, the one sharing a longer
 * start with the query comes first, since people rarely misspell a word's first
 * letters: "witer" is one edit from Water, Winter and Wither alike, but shares "wit"
 * only with Wither.
 *
 * @param word - One word of an item's name.
 * @param query - The normalised query.
 * @param allowance - The most edits allowed; see {@link editAllowance}.
 * @returns The edits times {@link EDIT_STEP}, plus the query characters after the start
 * it shares with the word; `Infinity` when the word is too many edits away.
 */
function misspellingPenalty(
  word: string,
  query: string,
  allowance: number,
): number {
  if (allowance === 0) {
    return Infinity;
  }
  const distance = editDistanceWithin(word, query, allowance);
  if (distance === Infinity) {
    return Infinity;
  }
  const differs = query
    .split('')
    .findIndex((char, index) => word[index] !== char);
  const shared = differs === -1 ? query.length : differs;
  return distance * EDIT_STEP + Math.min(query.length - shared, EDIT_STEP - 1);
}

/**
 * How strongly a query matched a name, strongest first. The tier decides the order;
 * the penalty only orders matches within one tier, so no penalty can lift a weaker
 * kind of match above a stronger one.
 *
 * @remarks
 * `writtenMatch` checks the literal tiers, through `substring`, and `fuzzyMatch` the rest,
 * each in exactly this order, returning the first that matches; reorder them together.
 */
const TIERS = [
  'exact',
  'prefix',
  'word',
  'wordStart',
  'acronym',
  'substring',
  'typo',
  'inOrder',
] as const;

/** One tier's share of the score. Penalties are capped below it. */
const TIER_SPAN = 2000;

/**
 * A match of the query in one name: its tier, and how far it falls short within it.
 * The penalty is a whole number, zero at best. Its meaning depends on the tier: the
 * characters left over for a prefix or acronym, the position for a word or substring,
 * the edits and unshared start for a typo (see {@link misspellingPenalty}), and skipped
 * plus left-over characters for letters in order.
 */
type Match = { tier: (typeof TIERS)[number]; penalty: number };

/** Whether the character at `index` separates words, or lies outside the value. */
function isBoundary(value: string, index: number): boolean {
  const char = value.charAt(index);
  return char === '' || char === ' ';
}

/** Classifies one occurrence of a query of `length` characters at `index`. */
function occurrenceTier(
  value: string,
  index: number,
  length: number,
): 'word' | 'wordStart' | 'substring' {
  if (!isBoundary(value, index - 1)) {
    return 'substring';
  }
  return isBoundary(value, index + length) ? 'word' : 'wordStart';
}

/**
 * Finds the strongest literal occurrence of the query inside the value.
 *
 * @returns A whole word beats the start of a word, which beats any other position;
 * within each, earlier is better. Undefined when the query does not occur.
 */
function literalMatch(value: string, query: string): Match | undefined {
  let best: Match | undefined;
  for (
    let index = value.indexOf(query);
    index !== -1;
    index = value.indexOf(query, index + 1)
  ) {
    const tier = occurrenceTier(value, index, query.length);
    if (best === undefined || TIERS.indexOf(tier) < TIERS.indexOf(best.tier)) {
      best = { tier, penalty: index };
    }
  }
  return best;
}

/**
 * Measures the query's characters appearing in order in the value, each at its earliest
 * position.
 *
 * @param value - A normalised display name or id.
 * @param query - The normalised query.
 * @returns Undefined when a character is missing; otherwise the characters skipped
 * between matches plus the characters the value is longer than the query.
 */
function inOrderPenalty(value: string, query: string): number | undefined {
  let position = -1;
  let gaps = 0;
  for (const char of query) {
    const next = value.indexOf(char, position + 1);
    if (next === -1) {
      return undefined;
    }
    if (position >= 0) {
      gaps += next - position - 1;
    }
    position = next;
  }
  return gaps + (value.length - query.length);
}

/**
 * Finds the strongest way one normalised name holds a normalised query as written.
 *
 * @remarks
 * Tiers, strongest first: the whole name; a prefix of it; a whole word; the start of a
 * word; the initials, exactly or as a prefix; anywhere inside it.
 *
 * @param value - A normalised display name or id.
 * @param query - The normalised query, never empty.
 * @returns Undefined when the name does not hold the query.
 */
function writtenMatch(value: string, query: string): Match | undefined {
  if (value === query) {
    return { tier: 'exact', penalty: 0 };
  }
  if (value.startsWith(query)) {
    return { tier: 'prefix', penalty: value.length - query.length };
  }

  const literal = literalMatch(value, query);
  if (literal !== undefined && literal.tier !== 'substring') {
    return literal;
  }

  // Splitting a name costs more than the rest, and few start with the query's letter.
  if (value.charAt(0) === query.charAt(0)) {
    const initials = wordsOf(value)
      .map((word) => word.charAt(0))
      .join('');
    if (initials.startsWith(query)) {
      return { tier: 'acronym', penalty: initials.length - query.length };
    }
  }
  return literal;
}

/**
 * Finds the strongest way one normalised name matches a normalised query that it does not
 * hold as written: a word within the query's {@link editAllowance}, then its letters in
 * order. Every such match scores below every match {@link writtenMatch} finds.
 *
 * @param value - A normalised display name or id.
 * @param query - The normalised query, never empty.
 * @returns Undefined when the name does not match.
 */
function fuzzyMatch(value: string, query: string): Match | undefined {
  const allowance = editAllowance(query);
  const typoPenalty = Math.min(
    ...wordsOf(value).map((word) => misspellingPenalty(word, query, allowance)),
  );
  if (typoPenalty !== Infinity) {
    return { tier: 'typo', penalty: typoPenalty };
  }

  const penalty = inOrderPenalty(value, query);
  return penalty === undefined ? undefined : { tier: 'inOrder', penalty };
}

/**
 * Scores one match of a name.
 *
 * @param match - The match, or undefined when the name did not match.
 * @param source - Where the name came from. Penalties are doubled so that an id can
 * score one below the same match on a display name: less than one whole step of
 * penalty, so it only breaks ties.
 * @returns Zero when the name did not match; otherwise higher is better.
 */
function scoreMatch(match: Match | undefined, source: 'name' | 'id'): number {
  if (match === undefined) {
    return 0;
  }
  const tierScore = (TIERS.length - TIERS.indexOf(match.tier)) * TIER_SPAN;
  const penalty = match.penalty * 2 + (source === 'id' ? 1 : 0);
  return tierScore - Math.min(penalty, TIER_SPAN - 1);
}

/**
 * The lowest score of a match that contains the query as written: a substring match
 * with the largest penalty. Misspellings and scattered letters score below it.
 */
const LITERAL_FLOOR =
  (TIERS.length - TIERS.indexOf('substring')) * TIER_SPAN - (TIER_SPAN - 1);

/** An item's entry and how well it matched, higher being better. */
type Ranked = { entry: Searchable; score: number };

/**
 * Scores and orders items against a query by display name and id.
 *
 * @remarks
 * The strongest of the source display name, shown display name (see `summarize`) and id
 * matches counts. An id match ranks just below the same match on a display name, never
 * below a weaker kind of match. Equal scores order by shown display name, then an
 * unstarred item before its starred version, see {@link isStarred}, then id, under a
 * pinned locale so the order does not depend on the host.
 *
 * Misspellings and scattered letters count only when no entry holds the query as
 * written. Otherwise they bury good matches under unrelated words: "mayor" would find
 * Maxor and Taylor beside the mayors. So ranking runs in two passes: every entry is
 * scored on the literal tiers, and only when none matched are they scored again on the
 * fuzzy tiers, so a query that matches as written measures no edit distance. Callers
 * pass entries already filtered, so a filter that leaves no literal match still gets the
 * fuzzy ones.
 *
 * @param entries - The prepared items to scan; every one is scored on each call.
 * @param query - What the user typed; see {@link normalise}.
 * @param levels - The level style of the shown names equal scores order by.
 * @returns Every match with its score, best first. A query of nothing but
 * separators matches nothing.
 */
function rankMatches(
  entries: readonly Searchable[],
  query: string,
  levels: LevelStyle,
): Ranked[] {
  const needle = normalise(query);
  if (needle === '') {
    return [];
  }

  const scored = (match: typeof writtenMatch) =>
    entries.flatMap((entry): Ranked | [] => {
      let score = Math.max(
        scoreMatch(match(entry.name, needle), 'name'),
        scoreMatch(match(entry.id, needle), 'id'),
      );
      for (const name of entry.shown) {
        score = Math.max(score, scoreMatch(match(name, needle), 'name'));
      }
      return score > 0 ? { entry, score } : [];
    });
  const written = scored(writtenMatch);
  return (written.length > 0 ? written : scored(fuzzyMatch)).sort(
    (a, b) =>
      b.score - a.score ||
      shownName(a.entry.record, levels).localeCompare(
        shownName(b.entry.record, levels),
        'en',
      ) ||
      Number(isStarred(a.entry.record.id)) -
        Number(isStarred(b.entry.record.id)) ||
      a.entry.record.id.localeCompare(b.entry.record.id, 'en'),
  );
}

/** A family member and its tag. */
type Member = { entry: Searchable; family: FamilyTag };

/** The snapshot as search reads it, built once per catalog. */
export type SearchIndex = {
  /**
   * Every item, prepared for matching. It lives and dies with the index, so a new
   * snapshot never matches against an old one's names.
   */
  readonly entries: readonly Searchable[];
  /** Each family's members with their tags, in variant order, by family key. */
  readonly members: ReadonlyMap<string, readonly Member[]>;
  /** Every family member of each kind, so a variant word scans only those. */
  readonly kindMembers: ReadonlyMap<FamilyTag['kind'], readonly Searchable[]>;
  /** The highest minion tier or book level present, so a larger number reads as a word. */
  readonly maxTier: number;
  /** How its rows show an item. */
  readonly style: SummaryStyle;
};

/**
 * Indexes search records for {@link searchPage}: normalises their names and lists each
 * family's members.
 *
 * @remarks
 * A category filter keeps or drops a family whole, so every member of a family must
 * share its category; a family that mixes them is refused.
 *
 * @param records - Every item's record; see {@link searchRecords}.
 * @param style - How rows show an item. The other level style's names are matched as
 * well, so both spellings stay searchable in either style where the game writes the
 * level in Roman numerals; a name it writes with digits keeps them in both.
 * @returns The index, which holds the records themselves, not copies.
 * @throws Error naming the family when its members fall in different categories.
 */
export function searchIndex(
  records: readonly SearchRecord[],
  style: SummaryStyle,
): SearchIndex {
  const entries = records.map(searchable);
  const members = new Map<string, Member[]>();
  const kindMembers = new Map<FamilyTag['kind'], Searchable[]>();
  let maxTier = 0;
  for (const entry of entries) {
    const { family, category } = entry.record;
    if (!family) {
      continue;
    }
    const list = members.get(family.key) ?? [];
    const familyCategory = list[0]?.entry.record.category;
    if (familyCategory && familyCategory !== category) {
      throw new Error(
        `Family ${family.key} mixes the ${familyCategory} and ${category} categories, so a category filter would split it.`,
      );
    }
    list.push({ entry, family });
    members.set(family.key, list);
    const ofKind = kindMembers.get(family.kind) ?? [];
    ofKind.push(entry);
    kindMembers.set(family.kind, ofKind);
    if (family.kind !== 'pet') {
      maxTier = Math.max(maxTier, family.order);
    }
  }
  for (const list of members.values()) {
    list.sort((a, b) => a.family.order - b.family.order);
  }
  return {
    entries,
    members,
    kindMembers,
    maxTier,
    style,
  };
}

/** Whether a search filter keeps an entry. */
type Keeps = (entry: Searchable) => boolean;

/**
 * Builds the test a search filter applies to each entry.
 *
 * @remarks
 * Filtering on each search is deliberately not indexed: one pass is far cheaper than
 * the ranking that follows, and a second structure would have to stay in sync.
 *
 * @param filter - The categories and rarities to keep; see {@link SearchFilter}.
 * @returns A test passing entries in any of the categories and any of the rarities,
 * where an absent or empty list passes every entry.
 */
function keeps({ categories, rarities }: SearchFilter = {}): Keeps {
  const inCategory = categories?.length ? new Set(categories) : undefined;
  const inRarity = rarities?.length ? new Set(rarities) : undefined;
  return ({ record }) =>
    (inCategory?.has(record.category) ?? true) &&
    (inRarity?.has(record.rarity) ?? true);
}

/** Items that share a row: one item, or members of one family. */
type Group =
  | { kind: 'item'; entry: Searchable }
  | {
      kind: 'family';
      key: string;
      members: Member[];
      /**
       * The member the query named; a targeted group holds the family's members the
       * filter keeps.
       */
      target?: string;
    };

/** A group holding members of one family. */
type FamilyGroup = Extract<Group, { kind: 'family' }>;

/**
 * Finds the one member of a group that a query names by its id, or by a display name no
 * other member shares.
 *
 * @param members - The group's members.
 * @param needle - The normalised query.
 * @returns That member's id, or `undefined` when the query names none or several.
 */
function namedMember(
  members: readonly Member[],
  needle: string,
): string | undefined {
  const named = members.filter(
    ({ entry: { id, name, shown } }) =>
      id === needle || name === needle || shown.includes(needle),
  );
  const [only, ...rest] = named;
  return only && rest.length === 0 ? only.entry.record.id : undefined;
}

/**
 * Turns one group into the row the client receives.
 *
 * @param index - The search index.
 * @param group - The group, members in any order.
 * @returns An item row, or a family row when two or more members are shown, its members
 * in variant order: rarity for pets, tier for minions, level for books.
 */
function toRow(index: SearchIndex, group: Group): SearchRow {
  if (group.kind === 'item') {
    return { kind: 'item', item: summaryOf(group.entry.record, index.style) };
  }
  const [only, ...rest] = group.members;
  if (only && rest.length === 0) {
    return { kind: 'item', item: summaryOf(only.entry.record, index.style) };
  }
  return {
    kind: 'family',
    key: group.key,
    members: group.members
      .toSorted((a, b) => a.family.order - b.family.order)
      .map(({ entry, family }) => ({
        ...summaryOf(entry.record, index.style),
        family,
      })),
    ...(group.target && { target: group.target }),
  };
}

/**
 * Widens a group to its family's kept members with one of them as the target.
 *
 * @param index - The search index.
 * @param key - The family's key.
 * @param target - The id of the member the query named, which the filter keeps.
 * @param kept - The search filter's test.
 * @returns The targeted group.
 */
function targeted(
  index: SearchIndex,
  key: string,
  target: string,
  kept: Keeps,
): FamilyGroup {
  return {
    kind: 'family',
    key,
    members: (index.members.get(key) ?? []).filter(({ entry }) => kept(entry)),
    target,
  };
}

/**
 * The families a variant word points at: those of the word's kind whose kept members
 * match the rest of the query as written, not as a misspelling or scattered letters,
 * and include the named variant, each with every kept member.
 *
 * @param index - The search index.
 * @param variant - The variant word and the rest of the query.
 * @param kept - The search filter's test.
 * @returns Family groups with their target, best base match first.
 */
function targetedGroups(
  index: SearchIndex,
  variant: VariantWord,
  kept: Keeps,
): FamilyGroup[] {
  const groups = new Map<string, FamilyGroup>();
  const kinds: readonly FamilyTag['kind'][] =
    variant.kind === 'pet' ? ['pet'] : ['minion', 'book'];
  const candidates = kinds
    .flatMap((kind) => index.kindMembers.get(kind) ?? [])
    .filter(kept);
  for (const { entry, score } of rankMatches(
    candidates,
    variant.base,
    index.style.levels,
  )) {
    // A base nothing holds as written ranks only misspellings and scattered letters,
    // which a variant word never targets.
    if (score < LITERAL_FLOOR) {
      break;
    }
    const { family } = entry.record;
    if (!family || groups.has(family.key)) {
      continue;
    }
    const target = index.members
      .get(family.key)
      ?.find(({ family }) => family.order === variant.order);
    if (target && kept(target.entry)) {
      groups.set(
        family.key,
        targeted(index, family.key, target.entry.record.id, kept),
      );
    }
  }
  return [...groups.values()];
}

/**
 * Answers one page of a search as rows.
 *
 * @remarks
 * Matches are ranked, then folded into rows before the page is cut, so a family is never
 * split between pages. A family's row sits where its best member ranked and holds its
 * matching members; a family with one matching member is an ordinary item row. A query
 * that names one member, by its id, by a name no other member shares, or with a variant
 * word (`leg bee`, `mithril 3`), gets that family whole, with the member as its target.
 * Families a variant word names come first, then the query's own matches. The filter
 * narrows the items before any of this, so pages stay full and a filter that leaves
 * nothing matching as written still gets misspellings and scattered letters. Every
 * member of a family shares its category but not its rarity, so a family row, targeted
 * or not, holds only the members the filter keeps. When the filter drops the named member, nothing is
 * targeted and the rest of the family matches as usual.
 *
 * @param index - The search index.
 * @param query - What the user typed. Case and apostrophes are ignored, and each run of
 * whitespace, underscores and hyphens reads as one space, none at either end.
 * @param limit - The most rows to return. Zero or less returns none.
 * @param offset - How many of the best rows to skip. Less than zero skips none.
 * @param filter - The categories and rarities to keep; see {@link SearchFilter}.
 * Without it, every item is searchable.
 * @returns The page, with the offset of the next page, or `null` after the last row.
 */
export function searchPage(
  index: SearchIndex,
  query: string,
  limit: number,
  offset: number,
  filter?: SearchFilter,
): SearchPage {
  const kept = keeps(filter);
  const needle = normalise(query);
  const variant = parseVariantWord(needle, index.maxTier);
  const leading = variant ? targetedGroups(index, variant, kept) : [];
  // A map keeps its keys in first-seen order, which is each group's best rank. Family
  // keys hold a colon (`pet:BEE`), so the `item:` prefix keeps the two apart.
  const groups = new Map<string, Group>(
    leading.map((group) => [group.key, group]),
  );
  for (const { entry } of rankMatches(
    index.entries.filter(kept),
    needle,
    index.style.levels,
  )) {
    const { id, family } = entry.record;
    if (!family) {
      groups.set(`item:${id}`, { kind: 'item', entry });
      continue;
    }
    const group = groups.get(family.key);
    if (group?.kind !== 'family') {
      groups.set(family.key, {
        kind: 'family',
        key: family.key,
        members: [{ entry, family }],
      });
    } else if (!group.target) {
      group.members.push({ entry, family });
    }
  }
  for (const group of groups.values()) {
    if (group.kind !== 'family' || group.target) {
      continue;
    }
    const named = namedMember(group.members, needle);
    if (named) {
      groups.set(group.key, targeted(index, group.key, named, kept));
    }
  }
  const all = [...groups.values()];
  // Negative slice bounds count from the back, which would return the wrong rows.
  const start = Math.max(0, offset);
  const end = start + Math.max(0, limit);
  return {
    rows: all.slice(start, end).map((group) => toRow(index, group)),
    nextOffset: end < all.length ? end : null,
  };
}
