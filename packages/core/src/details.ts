import { Type } from 'typebox';
import type { Static } from 'typebox';
import { mobTypeLine } from './category.ts';
import type { Item } from './model.ts';
import { PetLevelsSchema } from './pet.ts';
import { StatLookSchema, packStatSymbols } from './stats.ts';
import type { StatLook, StatTable } from './stats.ts';

/** Plain text that keeps the game's private-use characters, so a page can draw them as glyphs. */
const GameTextSchema = Type.String();

/**
 * Game text of one or more lines, each `\n` ending a sentence, as {@link joinLines} joins
 * them. A page shows each break as a new line, such as with `white-space: pre-line`.
 */
const LinesSchema = Type.String();

/** A lore line that states a property of the item, such as `* Soulbound *`. */
export const MarkerSchema = Type.Union([
  Type.Literal('soulbound'),
  Type.Literal('co-op-soulbound'),
  Type.Literal('consumed-on-use'),
  Type.Literal('accessory-bag'),
  Type.Literal('combinable-in-anvil'),
  Type.Literal('collection-item'),
  Type.Literal('upgradable-at-kat'),
  Type.Literal('animated-skin'),
]);
export type Marker = Static<typeof MarkerSchema>;

/**
 * A short fact the lore states: a requirement to use the item, that it can be reforged,
 * how many gemstone slots it has, a marker line, or an enchanted book's "Applied To" or
 * "Conflicts" list, each list item as written.
 */
export const DetailTagSchema = Type.Union([
  Type.Object(
    { kind: Type.Literal('marker'), marker: MarkerSchema },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Literal('applies-to'),
      targets: Type.Immutable(Type.Array(Type.String())),
    },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Literal('conflicts'),
      with: Type.Immutable(Type.Array(Type.String())),
    },
    { additionalProperties: false },
  ),
  Type.Object(
    { kind: Type.Literal('requirement'), text: GameTextSchema },
    { additionalProperties: false },
  ),
  Type.Object(
    { kind: Type.Literal('reforgeable') },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Literal('gem-slots'),
      count: Type.Integer({ minimum: 0 }),
    },
    { additionalProperties: false },
  ),
]);
export type DetailTag = Static<typeof DetailTagSchema>;

/**
 * One stat the lore states, as {@link ItemDetailsSchema}'s `stats` and a stat list hold
 * it.
 */
const StatRowSchema = Type.Object(
  {
    label: Type.String(),
    value: Type.String(),
    ...StatLookSchema.properties,
  },
  { additionalProperties: false },
);

/**
 * One paragraph of lore below the stats: an ability, a list of stats, or text that no
 * other rule claimed.
 *
 * @remarks
 * Every `body` is its lore lines, breaking where a line ends a sentence (see
 * {@link LinesSchema}). An ability's `trigger` is how it is used, in sentence case
 * ("Right click"), or the heading itself for a set or piece bonus ("Full Set Bonus"). Its
 * `body` is the effect, and `costs` are its "Mana Cost", "Cooldown", "Soulflow Cost",
 * "Health Cost", "Vitality Cost" and "Coin Cost" lines, in lore order, each value as
 * written.
 *
 * A `stats` block is a run of stat lines such as `+55.08❤ Health`, one stat each, carried
 * as {@link ItemDetailsSchema}'s stats are. Its `title` is the paragraph's text before the
 * run, as lines, such as `At 250 Accessory Power:`, and empty when the run opens the
 * paragraph.
 */
export const DetailBlockSchema = Type.Union([
  Type.Object(
    {
      kind: Type.Literal('ability'),
      trigger: Type.String(),
      name: Type.String(),
      body: LinesSchema,
      costs: Type.Immutable(
        Type.Array(
          Type.Object(
            { label: Type.String(), value: GameTextSchema },
            { additionalProperties: false },
          ),
        ),
      ),
    },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Literal('stats'),
      title: LinesSchema,
      stats: Type.Immutable(Type.Array(StatRowSchema)),
    },
    { additionalProperties: false },
  ),
  Type.Object(
    { kind: Type.Literal('text'), body: LinesSchema },
    { additionalProperties: false },
  ),
]);
export type DetailBlock = Static<typeof DetailBlockSchema>;

/**
 * An item's lore read into structure: see {@link itemDetails}.
 *
 * @remarks
 * `type` is empty when the lore has no closing rarity line, or that line names only the
 * rarity. A stat's `value` is kept as written, so a pet's placeholder such as
 * `+{DEFENSE}` stays one; its `glyph` and `colour` are the stat table's, when it has
 * them. `pet`, present only on a pet whose text holds placeholders, gives their values,
 * so a page fills them in at any level of the pet's range.
 */
export const ItemDetailsSchema = Type.Object(
  {
    type: Type.String(),
    stats: Type.Immutable(Type.Array(StatRowSchema)),
    tags: Type.Immutable(Type.Array(DetailTagSchema)),
    blocks: Type.Immutable(Type.Array(DetailBlockSchema)),
    pet: Type.Optional(PetLevelsSchema),
  },
  { additionalProperties: false },
);
export type ItemDetails = Static<typeof ItemDetailsSchema>;
type Stat = ItemDetails['stats'][number];

/**
 * Reads an item's lore into its type, stats, tags, abilities, stat lists and text
 * paragraphs.
 *
 * @remarks
 * The details read the lore with each old stat symbol redrawn as its stat's pack glyph.
 * The item's lore itself keeps the symbols as written.
 *
 * @param item - The item, as the snapshot holds it.
 * @param table - The snapshot's stat table, which gives each stat its glyph and colour,
 * names the stats a stat list can hold, and redraws old stat symbols; `{}` reads the
 * stats without glyphs or colours, no stat lists, and the lore's symbols as written.
 * @returns The details, with the pet's values when it has them. Nothing the lore says is
 * lost: a paragraph no rule claims is kept as a text block, split only around its stat
 * lists.
 */
export function itemDetails(
  item: Pick<Item, 'lore' | 'petType' | 'petLevels'>,
  table: Readonly<StatTable>,
): ItemDetails {
  const { type, lore } = splitRarityLine(packStatSymbols(item.lore, table));
  const stats: Stat[] = [];
  const tags: DetailTag[] = [];
  const blocks: DetailBlock[] = [];
  let opening = true;
  for (const [index, paragraph] of paragraphs(lore).entries()) {
    // A pet's lore opens with its kind, such as "Mining Mount", ahead of its stats.
    const lines = item.petType && index === 0 ? paragraph.slice(1) : paragraph;
    // Readers that claim a whole paragraph run first, then those that claim single lines
    // or a wrapped requirement's lines.
    if (isControlHint(lines)) {
      continue;
    }
    const list = listTagOf(lines);
    if (list) {
      tags.push(list);
      continue;
    }
    const rest: string[] = [];
    for (const unit of tagUnits(lines)) {
      const tag = tagOf(unit);
      if (tag) {
        tags.push(tag);
      } else if (!REDUNDANT_LINES.has(unit)) {
        rest.push(unit);
      }
    }
    if (rest.length === 0) {
      continue;
    }
    const ability = abilityOf(rest);
    if (ability) {
      opening = false;
      blocks.push(ability);
      continue;
    }
    const read = rest.map(statOf);
    if (opening && read.every((stat): stat is Stat => stat !== undefined)) {
      stats.push(...read.map((stat) => styledStat(stat, table)));
      continue;
    }
    opening = false;
    blocks.push(...textBlocks(rest, table));
  }
  return {
    type,
    stats,
    tags,
    blocks,
    ...(item.petLevels && { pet: item.petLevels }),
  };
}

/**
 * A closing rarity line: the rarity, then the type in capitals, such as `EPIC DUNGEON SWORD`.
 *
 * @remarks
 * The rarities are written as the game writes them, with a space in `VERY SPECIAL`, so
 * they are listed here rather than taken from `RARITIES`. `ADMIN` and `UNKNOWN` are left
 * out: no lore closes with either.
 */
const RARITY_LINE =
  /^(?:VERY SPECIAL|COMMON|UNCOMMON|RARE|EPIC|LEGENDARY|MYTHIC|DIVINE|SPECIAL|ULTIMATE)(?: (.*))?$/;

/**
 * Takes the closing rarity line off the lore, reading the type from it.
 *
 * @param lore - The lore lines.
 * @returns The type in title case, empty when there is no such line or it names only
 * the rarity, and the lore without that line.
 */
function splitRarityLine(lore: readonly string[]): {
  type: string;
  lore: readonly string[];
} {
  const last = lore.findLastIndex((line) => line.trim() !== '');
  const match = RARITY_LINE.exec(lore[last]?.trim() ?? '');
  if (!match) {
    return { type: '', lore };
  }
  const type = (match[1] ?? '')
    .toLowerCase()
    .replaceAll(/\b\p{L}/gu, (letter) => letter.toUpperCase());
  return { type, lore: lore.toSpliced(last, 1) };
}

/** A gemstone slot line, such as `Gemstones: [] [⚔]`: one bracket group per slot. */
const GEM_SLOTS_LINE = /^Gemstones:(?: *\[[^\]]*\])+ *$/;
/** The line that says an item can be reforged. */
const REFORGEABLE_LINE = 'This item can be reforged!';
/**
 * A requirement, with or without a leading symbol such as ☠, captured without a final full
 * stop. It may span lines, as {@link tagUnits} joins a wrapped one.
 */
const REQUIREMENT_LINE = /^(?:[^\p{L}\s]+ )?Requires (.+?)\.?$/su;
/** A line that ends a sentence. */
const SENTENCE_END = /[.!?]$/;
/** A sentence or heading that ends inside a text, not at its end, so the text holds more than one. */
const INNER_END = /[.!?:] /;

/** Each marker's line, as the game writes it; keyed by marker so none can be missing. */
const MARKER_LINES: Readonly<Record<Marker, string>> = {
  soulbound: '* Soulbound *',
  'co-op-soulbound': '* Co-op Soulbound *',
  'consumed-on-use': 'Consumed on use',
  'accessory-bag': 'Works while in Accessory Bag!',
  'combinable-in-anvil': 'Combinable in Anvil',
  'collection-item': 'Collection Item',
  'upgradable-at-kat': 'Can be upgraded at Kat in The Hub!',
  'animated-skin': 'This skin is animated!',
};

/** The marker each marker line states, for lookup by line. */
const MARKER_BY_LINE: ReadonlyMap<string, Marker> = new Map(
  Object.entries(MARKER_LINES).map(([marker, line]) => [
    line,
    // `Object.entries` widens keys to string; MARKER_LINES's keys are exactly the markers.
    marker as Marker,
  ]),
);

/**
 * Lines that add nothing on a web page, dropped wherever they appear. "Reforge Stone"
 * opens a reforge stone's lore, and its type line already says it.
 */
const REDUNDANT_LINES: ReadonlySet<string> = new Set(['Reforge Stone']);

/**
 * The click sentences that only tell the player how to use an item in the game, which a
 * web page cannot, as the snapshot's lore writes them.
 *
 * @remarks
 * Listed rather than matched by pattern, because some click sentences are the only place
 * the lore says what an item does, such as the Sculptor's Axe's `Right-click on any log on
 * your island to turn it into a 6 sided log!`, the Campfire's `Right-click to toggle the
 * campfire!` or a dungeon sword's `Right-click to use your class ability!`. A sentence is
 * listed only when it names the in-game control for something the rest of the lore already
 * says, or a menu. A hint missing from this list stays text, so nothing is lost.
 */
const CONTROL_HINTS: ReadonlySet<string> = new Set([
  'Left-click to consume!',
  'Left-click to speed dial!',
  'Right-click a player to gift!',
  'Right-click on an NPC to use!',
  'Right-click on Kat to use!',
  'Right-click on your Kuudra Pet to apply this upgrade!',
  'Right-click on your summoned pet to apply this skin!',
  'Right-click on your summoned pet to feed it!',
  'Right-click on your summoned pet to give it this item!',
  'Right-click on your summoned pet to remove its item!',
  'Right-click on your summoned pet to use!',
  'Right-click on your wisp to upgrade it!',
  'Right-click to add this pet to your pet menu!',
  'Right-click to configure!',
  'Right-click to consume!',
  'Right-click to equip!',
  'Right-click to open menu!',
  'Right-click to open!',
  'Right-click to send to Hunting Box!',
  'Right-click to view recipes!',
  'Shift Right-click to move all!',
]);

/** The space after a sentence's closing "!", where a paragraph of hints splits. */
const AFTER_EXCLAMATION = /(?<=!) +/;

/**
 * Tells whether a paragraph is an in-game control hint such as "Right-click to open!".
 *
 * @param lines - The paragraph's lines, trimmed.
 * @returns `true` when every sentence of the paragraph is one of {@link CONTROL_HINTS}.
 */
function isControlHint(lines: readonly string[]): boolean {
  return lines
    .join(' ')
    .split(AFTER_EXCLAMATION)
    .every((sentence) => CONTROL_HINTS.has(sentence));
}

/**
 * Reads a paragraph as an "Applied To:" or "Conflicts:" list.
 *
 * @param lines - The paragraph's lines, trimmed.
 * @returns The tag, or `undefined` when the first line is not a list heading, the list is
 * empty, or any other line does not start with "- ", so a mixed paragraph stays text.
 */
function listTagOf(lines: readonly string[]): DetailTag | undefined {
  const [heading = '', ...entries] = lines;
  if (
    entries.length === 0 ||
    !entries.every((entry) => entry.startsWith('- '))
  ) {
    return undefined;
  }
  const items = entries.map((entry) => entry.slice(2));
  switch (heading) {
    case 'Applied To:':
      return { kind: 'applies-to', targets: items };
    case 'Conflicts:':
      return { kind: 'conflicts', with: items };
    default:
      return undefined;
  }
}

/**
 * Splits a paragraph into the units read as tags: each line alone, except a requirement
 * that wraps, which takes the lines up to the one that ends its sentence, joined by `\n`.
 *
 * @param lines - The paragraph's lines, trimmed.
 * @returns The units, in order, holding every line once.
 *
 * @remarks
 * A requirement line followed by no line that ends a sentence stands alone, as a rune's
 * `Requires level 0` above its `Helmet` line does.
 */
function tagUnits(lines: readonly string[]): string[] {
  const units: string[] = [];
  let at = 0;
  while (at < lines.length) {
    const line = lines[at] ?? '';
    const wraps = REQUIREMENT_LINE.test(line) && !SENTENCE_END.test(line);
    const end = wraps
      ? lines.findIndex(
          (later, index) => index > at && SENTENCE_END.test(later),
        )
      : -1;
    const next = end === -1 ? at + 1 : end + 1;
    units.push(lines.slice(at, next).join('\n'));
    at = next;
  }
  return units;
}

/**
 * Reads one unit of a paragraph as a tag; see {@link tagUnits}.
 *
 * @param unit - A lore line, or a wrapped requirement's lines joined by `\n`.
 * @returns The tag, or `undefined` when the unit is none. A requirement whose text holds
 * another sentence, or a heading over a list, is none, so the unit stays text whole.
 */
function tagOf(unit: string): DetailTag | undefined {
  const marker = MARKER_BY_LINE.get(unit);
  if (marker) {
    return { kind: 'marker', marker };
  }
  if (GEM_SLOTS_LINE.test(unit)) {
    return { kind: 'gem-slots', count: unit.split('[').length - 1 };
  }
  if (unit === REFORGEABLE_LINE) {
    return { kind: 'reforgeable' };
  }
  const requirement = REQUIREMENT_LINE.exec(unit)?.[1]?.replaceAll('\n', ' ');
  return requirement === undefined || INNER_END.test(requirement)
    ? undefined
    : { kind: 'requirement', text: requirement };
}

/** An ability paragraph's first line: the heading, then the name and any trigger. */
const ABILITY_HEADING =
  /^(Ability|Item Ability|Full Set Bonus|Piece Bonus): *(.*)$/;
/** The headings whose trigger is written after the name, in capitals. */
const TRIGGERED_HEADINGS: ReadonlySet<string> = new Set([
  'Ability',
  'Item Ability',
]);
/** A trigger such as `RIGHT CLICK`, which follows the name after two or more spaces. */
const TRIGGER = /^[A-Z][A-Z ]*$/;
/** A set bonus's piece counter, such as `(0/4)`, ending the heading. */
const PIECE_COUNTER = /\(\d+\/\d+\)$/;
/** An ability's cost line; the value is everything after the label, as written. */
const COST_LINE =
  /^(Mana Cost|Cooldown|Soulflow Cost|Health Cost|Vitality Cost|Coin Cost): (.+)$/;

/**
 * Reads a paragraph as an ability, when its first line is an ability heading.
 *
 * @param lines - The paragraph's lines, trimmed.
 * @returns The ability, or `undefined` when the paragraph does not open with a heading.
 * Its effect is the lines after the heading that are not cost lines.
 */
function abilityOf(lines: readonly string[]): DetailBlock | undefined {
  const [, heading, written] = ABILITY_HEADING.exec(lines[0] ?? '') ?? [];
  if (heading === undefined || written === undefined) {
    return undefined;
  }
  const withoutCounter = written.replace(PIECE_COUNTER, '').trimEnd();
  const costs: { label: string; value: string }[] = [];
  const effect: string[] = [];
  for (const line of lines.slice(1)) {
    const [, label, value] = COST_LINE.exec(line) ?? [];
    if (label !== undefined && value !== undefined) {
      costs.push({ label, value });
    } else {
      effect.push(line);
    }
  }
  return {
    kind: 'ability',
    ...(TRIGGERED_HEADINGS.has(heading)
      ? splitTrigger(withoutCounter)
      : { trigger: heading, name: withoutCounter }),
    body: joinLines(effect),
    costs,
  };
}

/**
 * Splits an ability heading's text into its name and trigger.
 *
 * @param written - The text after the colon, such as `Throw  RIGHT CLICK`.
 * @returns The name, and the trigger in sentence case, or `Ability` when none is written.
 *
 * @remarks
 * The trigger is found from the last double space rather than by a regular expression
 * ending in a run of spaces, which would take quadratic time on a line of many spaces.
 */
function splitTrigger(written: string): { trigger: string; name: string } {
  const gap = written.lastIndexOf('  ');
  const capitals = gap === -1 ? '' : written.slice(gap + 2);
  if (!TRIGGER.test(capitals)) {
    return { trigger: 'Ability', name: written };
  }
  return {
    trigger: capitals.charAt(0) + capitals.slice(1).toLowerCase(),
    name: written.slice(0, gap).trimEnd(),
  };
}

/** A `Name: value` stat line. */
const STAT_LINE = /^([^:]+): (.+)$/;
/** A tool's `Breaking Power N` line, the one stat written without a colon. */
const BREAKING_POWER_LINE = /^Breaking Power (\d+)$/;

/**
 * Reads one line as a stat.
 *
 * @param line - A lore line.
 * @returns The stat, or `undefined` when the line is none. A mob's type line, such as
 * `Mob Types: Aquatic, Animal`, is none, though it is written as `Name: value`: it says
 * what the mob is, as its summary's `mobTypes` reads it, so it stays text.
 */
function statOf(line: string): Stat | undefined {
  if (mobTypeLine(line) !== undefined) {
    return undefined;
  }
  const power = BREAKING_POWER_LINE.exec(line)?.[1];
  if (power !== undefined) {
    return { label: 'Breaking Power', value: power };
  }
  const [, label, value] = STAT_LINE.exec(line) ?? [];
  return label === undefined || value === undefined
    ? undefined
    : { label, value };
}

/**
 * A stat list's line, such as `+55.08❤ Health` or `+5% ☣ Crit Chance`: a signed number or
 * a pet's placeholder, an optional `%`, an optional glyph, then the stat's name.
 */
const LISTED_STAT_LINE = /^([+-](?:\d[\d,.]*|\{\w+\})%?) *(\S)? +(.+)$/u;

/**
 * Looks a stat's name up in the stat table.
 *
 * @param table - The stat table.
 * @param label - The stat's name, as written.
 * @returns Its glyph and colour, or `undefined` when the table lacks it.
 */
function lookOf(
  table: Readonly<StatTable>,
  label: string,
): StatLook | undefined {
  return Object.hasOwn(table, label) ? table[label] : undefined;
}

/**
 * A stat label that writes a glyph before the stat's name, such as Health's U+E010, then
 * `Health`.
 */
const GLYPH_LABEL = /^(\S) (.+)$/u;

/**
 * Gives a stat its look from the stat table.
 *
 * @remarks
 * A label that writes the stat's own glyph before its name, as a mob's `❤ Health: 55,000`
 * does once {@link packStatSymbols} has redrawn its ❤, reads as the name alone, so the
 * glyph leads the row as every other stat's does.
 *
 * @param stat - The stat, as its line writes it.
 * @param table - The stat table.
 * @returns The stat with its glyph and colour, when the table has them.
 */
function styledStat(stat: Stat, table: Readonly<StatTable>): Stat {
  const [, glyph, name] = GLYPH_LABEL.exec(stat.label) ?? [];
  const named = name === undefined ? undefined : lookOf(table, name);
  return name !== undefined && named?.glyph === glyph
    ? { label: name, value: stat.value, ...named }
    : { ...stat, ...lookOf(table, stat.label) };
}

/**
 * Reads one line as a stat list's line; see {@link LISTED_STAT_LINE}.
 *
 * @param line - A lore line.
 * @param table - The stat table.
 * @returns The stat with its glyph and colour, or `undefined` unless the table names the
 * stat and the line writes the same glyph as the table, or none where the table has none.
 * So `+12h Alchemy Level` and `+1x Damage` are no stat lines.
 */
function listedStatOf(
  line: string,
  table: Readonly<StatTable>,
): Stat | undefined {
  const [, value, glyph, label] = LISTED_STAT_LINE.exec(line) ?? [];
  if (value === undefined || label === undefined) {
    return undefined;
  }
  const look = lookOf(table, label);
  return look === undefined || look.glyph !== glyph
    ? undefined
    : { label, value, ...look };
}

/**
 * Reads a paragraph no other rule claimed as text, split around its runs of stat lines.
 *
 * @remarks
 * Each run becomes a stats block, titled by the paragraph's text since the previous run,
 * or since its start, and text after the last run becomes a text block. So a power stone's
 * `At 250 Accessory Power:` heads its list, while a sentence that only contains a stat, as
 * in `Gain +30% Ferocity`, stays text, since its line does not start with the number.
 *
 * @param lines - The paragraph's lines, trimmed.
 * @param table - The stat table, which names the stats a run can hold.
 * @returns The blocks, in lore order, holding every line once.
 */
function textBlocks(
  lines: readonly string[],
  table: Readonly<StatTable>,
): DetailBlock[] {
  const blocks: DetailBlock[] = [];
  let text: string[] = [];
  let run: Stat[] = [];
  for (const line of lines) {
    const stat = listedStatOf(line, table);
    if (stat) {
      run.push(stat);
      continue;
    }
    if (run.length > 0) {
      blocks.push({ kind: 'stats', title: joinLines(text), stats: run });
      text = [];
      run = [];
    }
    text.push(line);
  }
  if (run.length > 0) {
    blocks.push({ kind: 'stats', title: joinLines(text), stats: run });
  } else {
    blocks.push({ kind: 'text', body: joinLines(text) });
  }
  return blocks;
}

/**
 * A line break after a line that does not end a sentence, unless it opens a `- ` list
 * item after a heading ending in ":" or after another item. A wrapped dash, as in
 * `Stinks up your entire accessory bag` / `- somebody …`, is no item.
 */
const MID_SENTENCE_BREAK = /(?<![.!?])\n(?!- )|(?<![.!?:]|^- .*)\n(?=- )/gm;

/**
 * Joins a paragraph's lore lines into one text, keeping a line break only after a line
 * that ends a sentence, or before a list item; see {@link MID_SENTENCE_BREAK}.
 *
 * @remarks
 * The game wraps lore at a fixed width, often mid-sentence, so those breaks become spaces
 * and the text reads one sentence per line, as the lore's own short sentences do. Only the
 * ends of lines are read, so a full stop inside a line, as in `1.5`, never breaks it.
 *
 * @param lines - The paragraph's lines, trimmed; a line may hold `\n` breaks of its own.
 * @returns The text, such as `Heal 10❤ per hit.\nDeal +200% damage to ☠ Undead mobs.`
 */
function joinLines(lines: readonly string[]): string {
  return lines.join('\n').replaceAll(MID_SENTENCE_BREAK, ' ');
}

/**
 * Splits lore into paragraphs at blank lines.
 *
 * @param lore - The lore lines.
 * @returns Each paragraph's lines, trimmed, without empty paragraphs.
 */
function paragraphs(lore: readonly string[]): string[][] {
  const found: string[][] = [[]];
  for (const line of lore.map((line) => line.trim())) {
    if (line === '') {
      found.push([]);
    } else {
      found.at(-1)?.push(line);
    }
  }
  return found.filter((lines) => lines.length > 0);
}
