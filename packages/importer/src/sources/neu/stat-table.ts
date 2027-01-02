import type { CoverageEntry } from '@r0cksolid/emerald-core'
import { STAT_COLOURS, isPrivateUse, loreDetails } from '@r0cksolid/emerald-core/items'
import type { StatColour, StatLook, StatTable } from '@r0cksolid/emerald-core/items'
import { codePointLabel } from '@r0cksolid/emerald-icons'
import type { GlyphTable } from '@r0cksolid/emerald-icons'
import { stripDecoration } from '../../shared/formatting.ts'
import { loreRecordOf } from './items.ts'
import type { SourceItem } from './items.ts'

/**
 * The fortune families: each crop, tree, metal or block whose "<member> Fortune" stat
 * borrows the family stat's glyph when the pack draws none of its own.
 *
 * @remarks
 * Hypixel adds crops, metals and gemstones over time, and the pack does not always draw a
 * glyph for the new fortune. The import then reports that fortune in `meta.skipped`;
 * add its member here, one line, beside the others of its family. A member keeps its own
 * colour.
 */
export const FORTUNE_FAMILIES: Readonly<Record<string, string>> = {
  Wheat: 'Farming Fortune',
  Carrot: 'Farming Fortune',
  Potato: 'Farming Fortune',
  Pumpkin: 'Farming Fortune',
  'Melon Slice': 'Farming Fortune',
  Mushroom: 'Farming Fortune',
  'Cocoa Beans': 'Farming Fortune',
  Cactus: 'Farming Fortune',
  'Sugar Cane': 'Farming Fortune',
  'Nether Wart': 'Farming Fortune',
  Sunflower: 'Farming Fortune',
  Moonflower: 'Farming Fortune',
  'Wild Rose': 'Farming Fortune',
  Mangrove: 'Foraging Fortune',
  Fig: 'Foraging Fortune',
  Helix: 'Foraging Fortune',
  Ore: 'Mining Fortune',
  Block: 'Mining Fortune',
  Gemstone: 'Mining Fortune',
  'Dwarven Metal': 'Mining Fortune',
}

/** One imported item file, as the stat table reads it. */
export type StatSource = {
  /** The file, as `meta.skipped` names it. */
  file: string
  /** The parsed item, whose stripped lore and pet type decide its stats. */
  item: SourceItem
  /** The item's lore as NEU stores it, with its formatting codes. */
  rawLore: ReadonlyArray<string>
}

/** A stat table, and the stat lines and fortunes it could not account for. */
export type StatTableResult = {
  /** Every stat name, mapped to its glyph and colour when the lore gives them. */
  stats: StatTable
  /**
   * One entry per stat line whose colour the majority overrules, and per fortune left
   * without a glyph, for `meta.skipped`.
   */
  skipped: Array<CoverageEntry>
}

/**
 * Derives the stat table from NEU's lore: each stat's name, glyph and colour.
 *
 * @remarks
 * The names are every stat label {@link loreDetails} reads from any item, without a
 * symbol the label writes before the name; see {@link statLines}.
 *
 * A stat's colour is the code most of its stat lines give their value, in lines written
 * `§7<Name>: §<code><value>`. Each line that gives another code is reported, and the
 * majority wins.
 *
 * Its glyph is, in order of precedence: the pack glyph that most often precedes its name
 * in any lore line; for a "<member> Fortune" listed in {@link FORTUNE_FAMILIES}, its
 * family's pack glyph; otherwise the font symbol, such as `☯`, that most often precedes
 * its name: a character outside the private-use area that the glyph table draws from
 * Minecraft's own font. A fortune that has no pack glyph and is not listed is reported and
 * gets no glyph, so a new crop or metal shows up on the next import.
 *
 * A stat's raw line is found again by its plain text, which relies on three invariants:
 * - `SourceItem.lore` is {@link stripDecoration} of the raw lines, so a raw line, stripped and
 *   trimmed, is the line {@link loreDetails} read;
 * - `<label>: <value>` rebuilds that line, so a stat read another way, such as
 *   `Breaking Power 7`, finds no line and takes no colour from it;
 * - the first line that matches is the stat's line, which holds because no item repeats
 *   a stat.
 *
 * A line that is not found counts for no colour, silently.
 *
 * @param sources - Every imported item file, in file order.
 * @param glyphs - The icons' glyph table; a character outside it is no glyph.
 * @returns The table, keyed in UTF-16 code unit order with each look's keys in the order
 * glyph, colour, so the same input gives the same text; and the coverage entries, stat by
 * stat in that order, each stat's glyph entry before its colour entries.
 * @throws Error naming the stat and the tied codes or characters when two colours, two
 * pack glyphs or two font symbols are equally common for a stat.
 */
export function statTable(sources: ReadonlyArray<StatSource>, glyphs: Readonly<GlyphTable>): StatTableResult {
  const { firstFile, colourLines } = statLines(sources)
  // Plain `sort` compares UTF-16 code units, whatever the machine's locale.
  const names = [...firstFile.keys()].sort()
  const preceding = precedingSymbols(
    names,
    sources.flatMap(({ item }) => item.lore),
  )
  const looks = names.map((name) => {
    const glyph = statGlyph(name, preceding, glyphs, firstFile.get(name) ?? '')
    const colour = statColour(name, colourLines.get(name) ?? [])
    const look: StatLook = {
      ...(glyph.value !== undefined && { glyph: glyph.value }),
      ...(colour.value && { colour: colour.value }),
    }
    return { name, look, skipped: [...glyph.skipped, ...colour.skipped] }
  })
  return {
    stats: Object.fromEntries(looks.map(({ name, look }) => [name, look])),
    skipped: looks.flatMap(({ skipped }) => skipped),
  }
}

/** A stat's glyph or colour, and the coverage entries deriving it produced. */
type Derived<Value> = { value: Value | undefined; skipped: Array<CoverageEntry> }

/** One stat line's colour, and the file it is in. */
type ColourLine = { file: string; code: StatColour }

/** For each stat name, how often each character precedes it in lore text. */
type Preceding = ReadonlyMap<string, ReadonlyMap<string, number>>

/**
 * Reads every stat line of every source.
 *
 * @remarks
 * It reads each item's stats through {@link loreDetails} with an empty stat table: it
 * wants the stats unstyled, as the lore writes them, since the table is what it derives.
 * With no table, a label keeps any symbol the lore writes before the name, as a mob's
 * `❤ Health: 55,000` does, so the symbol and its space are dropped from the stat's name;
 * the raw line is still found by the label as written, and gives no colour, since it does
 * not read `§7<Name>: §<code>`. Core's `styledStat` reads such a label back as the stat
 * it names, so what is dropped here must stay a symbol it also takes off.
 *
 * @param sources - Every imported item file, in file order.
 * @returns The file each stat is first read from, which also lists every name; and each
 * stat's coloured lines, in file order. See {@link statTable} for how a raw line is found.
 */
function statLines(sources: ReadonlyArray<StatSource>): {
  firstFile: Map<string, string>
  colourLines: Map<string, Array<ColourLine>>
} {
  const firstFile = new Map<string, string>()
  const colourLines = new Map<string, Array<ColourLine>>()
  for (const { file, item, rawLore } of sources) {
    for (const { label, value } of loreDetails(loreRecordOf(item), {}).stats) {
      const name = label.replace(LEADING_SYMBOL, '')
      if (!firstFile.has(name)) {
        firstFile.set(name, file)
      }
      const line = rawLore.find((raw) => stripDecoration(raw).trim() === `${label}: ${value}`)
      const code = line === undefined ? undefined : lineColour(line, name)
      if (code === undefined) {
        continue
      }
      const lines = colourLines.get(name) ?? []
      lines.push({ file, code })
      colourLines.set(name, lines)
    }
  }
  return { firstFile, colourLines }
}

/**
 * Picks a stat's glyph by the precedence {@link statTable} documents.
 *
 * @param name - The stat.
 * @param preceding - The characters that precede each stat name; see
 * {@link precedingSymbols}.
 * @param glyphs - The icons' glyph table.
 * @param file - The file the stat is first read from, which a coverage entry names.
 * @returns The glyph, if any; and one entry when the stat is a fortune with no pack glyph
 * of its own and no listed family.
 * @throws Error when two pack glyphs or two font symbols tie; see {@link winner}.
 */
function statGlyph(name: string, preceding: Preceding, glyphs: Readonly<GlyphTable>, file: string): Derived<string> {
  /** The character that most often precedes a stat's name, among those that qualify. */
  const mostPreceding = (stat: string, qualifies: (char: string) => boolean) =>
    winner(
      stat,
      'preceded by',
      [...(preceding.get(stat) ?? [])].filter(([char]) => qualifies(char)),
    )
  /** Says whether a character is a pack glyph: private-use and in the glyph table. */
  const isPackGlyph = (char: string) => isPrivateUse(char) && Object.hasOwn(glyphs, char)
  /** Says whether a character is a font symbol: outside private use, in the glyph table. */
  const isFontSymbol = (char: string) => !isPrivateUse(char) && Object.hasOwn(glyphs, char)

  const own = mostPreceding(name, isPackGlyph)
  if (own !== undefined) {
    return { value: own, skipped: [] }
  }
  const member = FORTUNE_MEMBER.exec(name)?.[1]
  if (member !== undefined && !FAMILY_STATS.has(name)) {
    const family = Object.hasOwn(FORTUNE_FAMILIES, member) ? FORTUNE_FAMILIES[member] : undefined
    if (family === undefined) {
      return {
        value: undefined,
        skipped: [
          {
            kind: 'stat',
            file,
            reason: `Stat ${name} has no glyph of its own and no family to borrow one from; add ${member} to FORTUNE_FAMILIES.`,
          },
        ],
      }
    }
    const borrowed = mostPreceding(family, isPackGlyph)
    if (borrowed !== undefined) {
      return { value: borrowed, skipped: [] }
    }
  }
  return { value: mostPreceding(name, isFontSymbol), skipped: [] }
}

/**
 * Picks a stat's colour by majority.
 *
 * @param name - The stat.
 * @param lines - The stat's coloured lines, in file order.
 * @returns The colour most lines give, if any; and one entry per line that gives another.
 * @throws Error when two colours tie; see {@link winner}.
 */
function statColour(name: string, lines: ReadonlyArray<ColourLine>): Derived<StatColour> {
  const counts = new Map<StatColour, number>()
  for (const { code } of lines) {
    counts.set(code, (counts.get(code) ?? 0) + 1)
  }
  const chosen = winner(name, 'coloured', [...counts])
  return {
    value: chosen,
    skipped: lines.flatMap(({ file, code }) =>
      code === chosen
        ? []
        : [
            {
              kind: 'stat',
              file,
              reason: `Stat ${name} is coloured ${code} on this line, but ${chosen} on most; it takes ${chosen}.`,
            },
          ],
    ),
  }
}

/** A "<member> Fortune" stat name, capturing the member. */
const FORTUNE_MEMBER = /^(.+) Fortune$/
/** The family stats of {@link FORTUNE_FAMILIES}, which are fortunes without a member. */
const FAMILY_STATS: ReadonlySet<string> = new Set(Object.values(FORTUNE_FAMILIES))
/**
 * A symbol and a space before a stat's name in its label, as in `❤ Health`: a non-ASCII
 * symbol or other punctuation, as core's stat symbols are, or a resource pack's own
 * glyph, a private-use character, which core also reads back as a stat's glyph.
 */
export const LEADING_SYMBOL = /^(?![\0-\u007F])[\p{S}\p{Po}\p{Co}] /u
/** A Minecraft colour code at the start of a value. */
const COLOUR_CODE = /^[0-9a-f]$/

/**
 * Reads the colour a stat line gives its value.
 *
 * @param line - A raw lore line whose plain text is the stat's line.
 * @param name - The stat's name, without any symbol its label writes before it.
 * @returns The code, lowercased, when the line reads `§7<name>: §<code>`, ignoring case;
 * otherwise `undefined`, so a line of another form, such as `§7❤ Health: §a55,000`,
 * counts for nothing.
 */
function lineColour(line: string, name: string): StatColour | undefined {
  const prefix = `§7${name}: §`
  if (line.slice(0, prefix.length).toLowerCase() !== prefix.toLowerCase()) {
    return undefined
  }
  const code = line.charAt(prefix.length).toLowerCase()
  return STAT_COLOURS.find((colour) => colour === code)
}

/**
 * Counts the characters that directly precede each stat name in lore text, with at most
 * one space between them.
 *
 * @remarks
 * At each position the longest stat name that starts there is matched, and only when no
 * letter follows it, so `❣ Health Regen` counts for Health Regen and not Health. Names
 * match case-sensitively, as written in stat lines.
 *
 * @param names - Every stat name.
 * @param lines - Lore lines without formatting codes.
 * @returns For each stat name, how often each character precedes it.
 */
function precedingSymbols(names: ReadonlyArray<string>, lines: ReadonlyArray<string>): Preceding {
  const counts = new Map<string, Map<string, number>>()
  if (names.length === 0) {
    return counts
  }
  const longestFirst = [...names].sort((a, b) => b.length - a.length)
  const pattern = new RegExp(`(?:${longestFirst.map(escapeRegExp).join('|')})(?!\\p{L})`, 'gu')
  for (const line of lines) {
    for (const match of line.matchAll(pattern)) {
      const end = line[match.index - 1] === ' ' ? match.index - 1 : match.index
      const char = codePointBefore(line, end)
      if (char === undefined) {
        continue
      }
      const name = match[0]
      const chars = counts.get(name) ?? new Map<string, number>()
      chars.set(char, (chars.get(char) ?? 0) + 1)
      counts.set(name, chars)
    }
  }
  return counts
}

/**
 * Reads the code point that ends just before a position.
 *
 * @remarks
 * A code point spans at most two UTF-16 code units, so only the two before `end` are read.
 *
 * @param text - The text.
 * @param end - A UTF-16 index into it.
 * @returns The code point, or `undefined` at the start of the text.
 */
function codePointBefore(text: string, end: number): string | undefined {
  return Array.from(text.slice(Math.max(0, end - 2), end)).at(-1)
}

/**
 * Picks the most common of a stat's candidates.
 *
 * @param name - The stat, which a tie names.
 * @param verb - How the candidates relate to the stat, such as `coloured`, for the error.
 * @param counts - Each candidate and how often it occurs.
 * @returns The most common candidate, or `undefined` when there is none.
 * @throws Error naming the stat and the candidates when two or more are equally common.
 */
function winner<Candidate extends string>(
  name: string,
  verb: string,
  counts: ReadonlyArray<readonly [Candidate, number]>,
): Candidate | undefined {
  const most = Math.max(0, ...counts.map(([, count]) => count))
  const leaders = counts.flatMap(([candidate, count]) => (count === most && most > 0 ? [candidate] : [])).sort()
  if (leaders.length > 1) {
    throw new Error(
      `Stat ${name} is ${verb} ${leaders.map(describe).join(' and ')} equally often, so the import cannot choose between them.`,
    )
  }
  return leaders[0]
}

/**
 * Names a candidate in an error: a colour code as itself, a symbol with its code point.
 *
 * @param candidate - A colour code or one character.
 * @returns `a`, or `U+262F (☯)`.
 */
function describe(candidate: string): string {
  if (COLOUR_CODE.test(candidate)) {
    return candidate
  }
  return `${codePointLabel(candidate)} (${candidate})`
}

/**
 * Escapes a stat name for use inside a regular expression.
 *
 * @param text - The name.
 * @returns The name with every syntax character escaped.
 */
function escapeRegExp(text: string): string {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
}
