import { z } from 'zod'
import { CRAFT_SLOTS, RARITIES, completenessOf } from '@r0cksolid/emerald-core'
import type {
  Completeness,
  Cost,
  CoverageEntry,
  CraftSlot,
  ItemRecipe,
  Rarity,
  RecipeIssue,
} from '@r0cksolid/emerald-core'
import { MOB_KINDS, mobTypeLine } from '@r0cksolid/emerald-core/items'
import { mobId } from '@r0cksolid/emerald-core/mobs'
import type { MobVariantRecord, StoredDropSource } from '@r0cksolid/emerald-core/mobs'
import type { NpcRecord } from '@r0cksolid/emerald-core/npcs'
import type { CraftCost, TradeCost } from '@r0cksolid/emerald-core/recipes'
import { itemCategory } from './category.ts'
import type { SourceItem } from './items.ts'
import { isJsonObject } from '../../shared/json.ts'
import type { Json } from '../../shared/json.ts'
import { stripDecoration, rarityName, stripColors } from '../../shared/formatting.ts'

// A file is refused only for a value the importer uses, since NEU's files are edited by hand
// and a refused file loses its item. So a field may be `null` where that reads as absent, and
// a field that only some files use is `unknown`, which its parser checks.

/** Text that an empty value of any type stands in for, as in an empty crafting slot. */
const TextOrEmptySchema = z.union([z.string(), z.literal([0, false])]).nullish()

/** Ingredient texts, which {@link parseCosts} checks one at a time, once their recipe is kept. */
const CostsSchema = z.array(z.unknown()).nullish()

/** What {@link parseCounted} splits into an id and a count. */
const CountedSchema = z.union([z.string(), z.array(z.unknown())])

const CraftRecipeSchema = z.object({
  A1: TextOrEmptySchema,
  A2: TextOrEmptySchema,
  A3: TextOrEmptySchema,
  B1: TextOrEmptySchema,
  B2: TextOrEmptySchema,
  B3: TextOrEmptySchema,
  C1: TextOrEmptySchema,
  C2: TextOrEmptySchema,
  C3: TextOrEmptySchema,
  count: z.number().nullish(),
  overrideOutputId: z.string().nullish(),
})
type NeuCraftRecipe = z.infer<typeof CraftRecipeSchema>

const ForgeRecipeSchema = z.object({
  type: z.literal('forge'),
  inputs: CostsSchema,
  count: z.number().nullish(),
  overrideOutputId: z.string().nullish(),
  /** Seconds. */
  duration: z.number().nullish(),
})
type NeuForgeRecipe = z.infer<typeof ForgeRecipeSchema>

// A recipe without a usable output is left out on its own, so what else it holds must not
// refuse the file. The three kinds that can lack one have an entry schema, which checks only
// the output, and a schema of the other fields, for a recipe that is kept. An entry schema
// must be a loose object: a plain one would drop the fields the second schema reads.

const KatEntrySchema = z.looseObject({ type: z.literal('katgrade'), output: TextOrEmptySchema })
type NeuKatEntry = z.infer<typeof KatEntrySchema>

const KatRecipeSchema = z.object({
  /** The pet one tier below the output. */
  input: TextOrEmptySchema,
  items: CostsSchema,
  /** Anything but an amount is an issue of the recipe, which {@link parseKat} records. */
  coins: z.unknown().exactOptional(),
  /** Seconds. */
  time: z.number().nullish(),
})

const TradeEntrySchema = z.looseObject({ type: z.literal('trade'), result: CountedSchema.nullish() })
type NeuTradeEntry = z.infer<typeof TradeEntrySchema>

const TradeRecipeSchema = z.object({
  cost: TextOrEmptySchema,
  /** With `max`, the quantity range of the cost item; `cost` then carries no count. */
  min: z.unknown().exactOptional(),
  max: z.unknown().exactOptional(),
})

/** Listed in the seller's file, not the sold item's. */
const NpcEntrySchema = z.looseObject({ type: z.literal('npc_shop'), result: CountedSchema.nullish() })
type NeuNpcEntry = z.infer<typeof NpcEntrySchema>

const NpcRecipeSchema = z.object({ cost: CostsSchema })

/**
 * `ID:COUNT` or a bare `ID`. An `id` that is missing, or neither text nor a list, refuses the
 * file. Text that names no item or no usable count, such as `''`, only leaves out its drop. So
 * {@link DropSchema} reads the other fields after it, which the loose object keeps.
 * {@link parseCounted} owns the rule for a list.
 */
const DropIdSchema = z.looseObject({ id: CountedSchema })

const DropSchema = z.object({
  /** `2.5%`, `5% per Hit`, or a count range such as `x2-4`. */
  chance: z.string().nullish(),
  extra: z.array(z.string()).nullish(),
})

/** One mob, or one tier of a mob whose file lists several. */
const DropsRecipeSchema = z.object({
  type: z.literal('drops'),
  name: z.string().nullish(),
  level: z.number().exactOptional(),
  /**
   * The island NEU shows the mob on as its backdrop, by id; for a mob found in many places,
   * such as a sea creature, it is one of them.
   */
  panorama: z.string().exactOptional(),
  /** Requirements of the mob itself, applying to all of its drops. */
  extra: z.array(z.string()).nullish(),
  drops: z
    .array(
      z.looseObject({
        ...DropIdSchema.shape,
        /** Drops that can take this drop's place, each with its own chance. */
        alternatives: z.union([z.array(DropIdSchema), z.literal('').transform(() => [])]).nullish(),
      }),
    )
    .nullish(),
})
type NeuDropsRecipe = z.infer<typeof DropsRecipeSchema>

/** An entry of a file's `recipes`, of a type the importer reads. */
const RecipeEntrySchema = z.discriminatedUnion('type', [
  DropsRecipeSchema,
  z.object({ type: z.literal('crafting'), ...CraftRecipeSchema.shape }),
  ForgeRecipeSchema,
  KatEntrySchema,
  TradeEntrySchema,
  NpcEntrySchema,
])
type NeuRecipe = z.infer<typeof RecipeEntrySchema>

const RECIPE_TYPES: ReadonlySet<unknown> = new Set(RecipeEntrySchema.options.map(({ shape }) => shape.type.value))

/** The fields of a NEU `items/*.json` file that the importer reads. */
const ItemFileSchema = z.object({
  internalname: z.string(),
  displayname: z.string().nullish(),
  /** The 1.8 item the game shows, such as `minecraft:skull`. */
  itemid: z.unknown().exactOptional(),
  /** The 1.8 variant of `itemid`, such as a dye colour or a potion effect. */
  damage: z.unknown().exactOptional(),
  /** The item's NBT in Minecraft's stringified form. */
  nbttag: z.unknown().exactOptional(),
  lore: z.array(z.string()).nullish(),
  info: z.array(z.unknown()).nullish(),
  /** Unlock requirement of the item, applying to every recipe in the file. */
  crafttext: z.unknown().exactOptional(),
  /** The legacy place for a single crafting recipe, which {@link legacyCraftOf} reads. */
  recipe: z.unknown().exactOptional(),
  /** Checked one at a time by {@link recipeOf}, since newer NEU data can add a type. */
  recipes: z.array(z.unknown()).nullish(),
  /** The island an NPC stands on, by id. A few mob files give one too. */
  island: z.unknown().exactOptional(),
  /** Where on the island an NPC stands; anything but three numbers is no place. */
  x: z.unknown().exactOptional(),
  y: z.unknown().exactOptional(),
  z: z.unknown().exactOptional(),
})
export type NeuItemFile = z.infer<typeof ItemFileSchema>

/**
 * Reads the fields of a schema from a value. It gives Zod's copy, so a field the schema
 * doesn't list never refuses the value. The copy has that field only if the schema is loose.
 *
 * @remarks
 * The checks in `shared/checked.ts` keep the original value instead, and refuse one that holds a
 * `__proto__` key anywhere. They would refuse a whole file for such a key in a field nobody
 * reads. The copy is safe here because no file is kept: the parsers build new records from it,
 * and those go through `shared/checked.ts`.
 *
 * @throws Error naming the first field that has another shape.
 */
function read<Schema extends z.ZodType>(schema: Schema, value: unknown): z.infer<Schema> {
  const { data, error } = schema.safeParse(value)
  if (error) {
    const problem = z.prettifyError({ issues: error.issues.slice(0, 1) })
    throw new Error(`It does not fit the shape the importer reads:\n${problem}`)
  }
  return data
}

/**
 * Reads the parsed content of a NEU item file.
 *
 * @throws Error when the file names no item, or a field has a shape no parser can use.
 */
export function itemFileOf(content: Json): NeuItemFile {
  const name = isJsonObject(content) ? content.internalname : undefined
  if (typeof name !== 'string' || name === '') {
    throw new Error('The file has no internalname.')
  }
  return read(ItemFileSchema, content)
}

/**
 * An entry of `recipes`, or the type it gives when the importer reads no such recipe.
 *
 * @throws Error when the entry is `null`, or has a known type and another shape.
 */
function recipeOf(entry: unknown): NeuRecipe | { type: 'unsupported'; given: string } {
  if (entry === null) {
    throw new Error('A recipe of the file is null.')
  }
  const type = typeof entry === 'object' && entry !== undefined && 'type' in entry ? entry.type : undefined
  return RECIPE_TYPES.has(type) ? read(RecipeEntrySchema, entry) : { type: 'unsupported', given: String(type) }
}

/** The crafting recipe of the legacy field. A value with no slots, such as `[]`, is an empty grid. */
function legacyCraftOf(recipe: NonNullable<unknown>): NeuCraftRecipe {
  return read(CraftRecipeSchema, typeof recipe === 'object' && !Array.isArray(recipe) ? recipe : {})
}

/** The value of a field that must be text once it is used. */
export function textOf(field: string, value: unknown): string {
  if (typeof value !== 'string') {
    throw new TypeError(`Its ${field} is not text: ${String(value)}`)
  }
  return value
}

/** The value of a field that must be a number once it is used. */
function numberOf(field: string, value: unknown): number {
  if (typeof value !== 'number') {
    throw new TypeError(`Its ${field} is not a number: ${String(value)}`)
  }
  return value
}

type DistributiveOmit<Type, Key extends PropertyKey> = Type extends unknown ? Omit<Type, Key> : never

/** A recipe before the importer numbers it; ordinals span files. */
export type UnnumberedRecipe = DistributiveOmit<ItemRecipe, 'id'>

/** A coverage entry before the importer adds the source file. */
export type Skip = Omit<CoverageEntry, 'file'>

/** Where an NPC stands, before the importer names its island. */
type UnnamedPlace = Omit<NpcRecord, 'island'>

/** What one NEU item file contributes to the snapshot. */
export type ParsedFile = {
  item: SourceItem
  /** In source order. */
  recipes: Array<UnnumberedRecipe>
  /** One per drops entry, in source order, its island not yet named. */
  mobVariants: Array<MobVariantRecord>
  /** In source order. */
  dropSources: Array<StoredDropSource>
  /** Where the file's NPC stands, when the file is an NPC's and NEU gives its island. */
  npc?: UnnamedPlace
  skipped: Array<Skip>
  /** Source facts that disagree, where the file is kept as it is; for the operator. */
  warnings: Array<string>
}

/** Records something the parsers left out. */
type Report = (kind: Skip['kind'], reason: string) => void

/** Records source facts that disagree, where the parsers kept the record. */
type Warn = (warning: string) => void

/**
 * Collects the issues of one recipe while its costs are parsed.
 *
 * @remarks
 * An invalid cost is also reported as a left-out ingredient, so the coverage list keeps
 * every input the snapshot lacks. A missing cost leaves nothing out, so it is an issue
 * only.
 */
type Issues = {
  /** Records source text that cannot be a cost here, and why. */
  readonly invalid: (text: string, reason: string, slot?: CraftSlot) => void
  /** Records a required cost the source does not give. */
  readonly missing: () => void
  /** The recipe's completeness, from what was recorded so far. */
  readonly completeness: () => Completeness
}

/**
 * Starts the issues of one recipe.
 *
 * @param report - Receives each invalid cost as a left-out ingredient.
 * @returns An empty collector.
 */
function collectIssues(report: Report): Issues {
  const issues: Array<RecipeIssue> = []
  return {
    invalid: (text, reason, slot) => {
      report('ingredient', reason)
      issues.push({ kind: 'invalid-cost', text, ...(slot && { slot }) })
    },
    missing: () => issues.push({ kind: 'missing-cost' }),
    completeness: () => completenessOf(issues),
  }
}

/** NEU's name for coins where an item id is expected. No such item exists. */
const COIN_ID = 'SKYBLOCK_COIN'

/** Zero as NEU writes a coin amount, such as `0` or `0.0`. */
const ZERO = /^0+(?:\.0+)?$/

const PET_LEVEL_PREFIX = /^\[Lvl \{LVL\}\]\s+/i

const WEB_PROTOCOLS = new Set(['http:', 'https:'])

/**
 * Whether a link is safe to show in a browser: it parses as a URL and uses http or https.
 *
 * @remarks
 * Anything else, such as `javascript:` or `http://[`, which passes a prefix check but
 * makes `new URL` throw, is left out.
 */
const isWebAddress = (link: string): boolean => WEB_PROTOCOLS.has(URL.parse(link)?.protocol ?? '')

/**
 * The rarity a Minecraft colour stands for, for text whose keyword is not a rarity. Dark red
 * (`4`) is left out: it writes ULTIMATE and ADMIN lines, whose keywords say so, but also the
 * names of mobs, which have no rarity.
 *
 * @remarks
 * A map, because the key is text from a NEU file and an object would also answer
 * inherited keys such as `constructor`.
 */
const COLOR_TO_RARITY = new Map<string, Rarity>([
  ['f', 'COMMON'],
  ['a', 'UNCOMMON'],
  ['9', 'RARE'],
  ['5', 'EPIC'],
  ['6', 'LEGENDARY'],
  ['d', 'MYTHIC'],
  ['b', 'DIVINE'],
  ['c', 'SPECIAL'],
])

/**
 * Derives an item's rarity from its last non-empty lore line, which reads
 * `§<colour>§l<RARITY> <TYPE>`.
 *
 * @param lore - The item's lore with formatting codes.
 * @param displayName - The item's display name with formatting codes.
 * @returns The rarity named by the line's keyword, else by its colour, else by the
 * display name's leading colour, else `UNKNOWN`.
 */
function deriveRarity(lore: ReadonlyArray<string>, displayName: string): Rarity {
  const lastLine = lore.findLast((line) => line.trim().length > 0) ?? ''
  const words = stripDecoration(lastLine).trim().split(/\s+/)
  // Lore names a rarity as the model does, except for the space in VERY SPECIAL.
  const pair = words.slice(0, 2).join('_')
  const byKeyword = RARITIES.find((rarity) => rarity !== 'UNKNOWN' && (rarity === pair || rarity === words[0]))
  if (byKeyword) {
    return byKeyword
  }

  const lineColor = /^§([0-9a-f])§l/i.exec(lastLine)?.[1]
  const nameColor = /^§([0-9a-f])/i.exec(displayName)?.[1]
  return (
    COLOR_TO_RARITY.get(lineColor?.toLowerCase() ?? '') ??
    COLOR_TO_RARITY.get(nameColor?.toLowerCase() ?? '') ??
    'UNKNOWN'
  )
}

/**
 * Splits `ID:COUNT`, or a bare `ID` meaning one, on the last colon only, so ids such as
 * `LOG-1` and `SHEEP;1` pass through whole.
 *
 * @param value - The NEU text. A list in its place is split the same way, at its last `:`.
 * @returns The id and a positive whole count, or `undefined` when either is missing.
 * @throws Error when a list gives a usable count, since its id is then no text.
 */
function parseCounted(value: z.infer<typeof CountedSchema>): { id: string; count: number } | undefined {
  const separator = value.lastIndexOf(':')
  const id = separator === -1 ? value : value.slice(0, separator)
  const count = separator === -1 ? 1 : Number(value.slice(separator + 1))
  return id !== '' && Number.isInteger(count) && count > 0 ? { id: textOf('item id', id), count } : undefined
}

/**
 * Parses an ingredient into a cost. {@link COIN_ID} becomes a coin amount, which is zero
 * only when NEU writes a zero, as for a free offer.
 *
 * @param value - The NEU ingredient text, `ID:COUNT` or a bare `ID`.
 * @param issues - Receives the text when it cannot be represented.
 * @param slot - The crafting grid slot the text fills, if any.
 * @returns The cost, or `undefined` after recording an issue.
 */
function parseCost(value: string, issues: Issues, slot?: CraftSlot): Cost | undefined {
  if (value === COIN_ID || value.startsWith(`${COIN_ID}:`)) {
    // A bare id means one, as it does for items.
    const text = value === COIN_ID ? '1' : value.slice(COIN_ID.length + 1)
    const amount = Number(text)
    // `Number` also gives zero for a blank text and for an amount too small to hold.
    if (Number.isFinite(amount) && (amount > 0 || ZERO.test(text))) {
      return { kind: 'coins', amount }
    }
    issues.invalid(value, `Coin amount is not zero or more: ${value}`, slot)
    return undefined
  }
  const counted = parseCounted(value)
  if (counted) {
    return { kind: 'item', ...counted }
  }
  issues.invalid(value, `Ingredient is not an item id with a positive whole count: ${value}`, slot)
  return undefined
}

/**
 * Parses several ingredients, leaving out the texts that cannot be represented, and zero
 * coins, which are no cost: an offer for only those is complete without costs.
 *
 * @param values - The NEU ingredients.
 * @param issues - Receives each text that cannot be represented, such as `''`.
 * @returns The costs in source order.
 * @throws Error when an ingredient is not text, such as `1`, which refuses the whole file.
 */
function parseCosts(values: ReadonlyArray<unknown>, issues: Issues): Array<Cost> {
  return values
    .flatMap((value) => parseCost(textOf('ingredient', value), issues) ?? [])
    .filter((cost) => cost.kind === 'item' || cost.amount > 0)
}

/**
 * Parses a cost that must be an item, because its recipe kind has no place for coins.
 *
 * @param value - The NEU ingredient text.
 * @param issues - Receives the text when it cannot be represented.
 * @param slot - The crafting grid slot the text fills, if any.
 * @returns The item cost, or `undefined` after recording an issue.
 */
function parseItemCost(value: string, issues: Issues, slot?: CraftSlot) {
  const cost = parseCost(value, issues, slot)
  if (cost?.kind === 'coins') {
    issues.invalid(value, `Coins are not a valid ingredient here: ${value}`, slot)
    return undefined
  }
  return cost
}

/**
 * Parses one crafting grid. Empty slots are part of the grid, not skipped ingredients.
 *
 * @param recipe - The NEU crafting entry.
 * @param file - The file listing it.
 * @param report - Receives each slot that cannot be represented.
 * @returns The recipe with its filled slots in grid order, incomplete when a slot
 * cannot be represented.
 */
function parseCraft(recipe: NeuCraftRecipe, file: NeuItemFile, report: Report): UnnumberedRecipe {
  const issues = collectIssues(report)
  const costs = CRAFT_SLOTS.flatMap((slot): Array<CraftCost> => {
    const value = recipe[slot]
    const cost = value ? parseItemCost(value, issues, slot) : undefined
    return cost ? [{ ...cost, slot }] : []
  })
  return {
    kind: 'craft',
    output: recipe.overrideOutputId ?? file.internalname,
    outputCount: recipe.count ?? 1,
    completeness: issues.completeness(),
    costs,
  }
}

const HOTM_TIER = /Requires:\s*HotM\s*(\d+)/i

/**
 * Parses one forge entry.
 *
 * @param recipe - The NEU forge entry.
 * @param file - The file listing it; its `crafttext` may name a HotM tier.
 * @param report - Receives each input that cannot be represented.
 * @returns The forge recipe, incomplete when an input cannot be represented.
 */
function parseForge(recipe: NeuForgeRecipe, file: NeuItemFile, report: Report): UnnumberedRecipe {
  const hotmTier = HOTM_TIER.exec(String(file.crafttext ?? ''))?.[1]
  const issues = collectIssues(report)
  const costs = parseCosts(recipe.inputs ?? [], issues)
  return {
    kind: 'forge',
    output: recipe.overrideOutputId ?? file.internalname,
    outputCount: recipe.count ?? 1,
    durationSeconds: recipe.duration ?? 0,
    ...(hotmTier !== undefined && { hotmTier: Number(hotmTier) }),
    completeness: issues.completeness(),
    costs,
  }
}

/**
 * Parses one Kat upgrade. The previous pet tier, when given, is its first cost.
 *
 * @param entry - The NEU Kat entry.
 * @param report - Receives the entry when it names no output pet, and each unusable cost.
 * @returns The Kat recipe, incomplete without its input pet or with a cost that cannot
 * be represented, or `undefined` after reporting. Whether it costs the one pet it must is the
 * whole import's to check, since only that knows every pet.
 */
function parseKat(entry: NeuKatEntry, report: Report): UnnumberedRecipe | undefined {
  const { output } = entry
  if (!output) {
    report('recipe', 'Kat upgrade is missing its output pet.')
    return undefined
  }
  const recipe = read(KatRecipeSchema, entry)
  const issues = collectIssues(report)
  if (!recipe.input) {
    issues.missing()
  }
  const items = parseCosts(recipe.items ?? [], issues)
  // Zero is a free upgrade, as NEU writes the Bee pet's; it is no cost at all.
  const coins = recipe.coins ?? 0
  const coinsValid = typeof coins === 'number' && Number.isFinite(coins) && coins >= 0
  if (!coinsValid) {
    issues.invalid(String(coins), `Kat coin amount is not zero or more: ${String(coins)}`)
  }
  return {
    kind: 'kat',
    output,
    outputCount: 1,
    durationSeconds: recipe.time ?? 0,
    completeness: issues.completeness(),
    costs: [
      ...(recipe.input ? [{ kind: 'item' as const, id: recipe.input, count: 1 }] : []),
      ...items,
      ...(coinsValid && coins > 0 ? [{ kind: 'coins' as const, amount: coins }] : []),
    ],
  }
}

/**
 * Parses one trade. `min` and `max` are the quantity range of the cost item.
 *
 * @param entry - The NEU trade entry.
 * @param report - Receives the entry when its result cannot be represented, and its cost
 * when that cannot be.
 * @returns The trade recipe, incomplete without a usable cost, or `undefined` after
 * reporting.
 */
function parseTrade(entry: NeuTradeEntry, report: Report): UnnumberedRecipe | undefined {
  const result = parseCounted(entry.result ?? '')
  if (!result) {
    report('recipe', `Trade result is not an item: ${String(entry.result)}`)
    return undefined
  }
  const recipe = read(TradeRecipeSchema, entry)
  const issues = collectIssues(report)
  if (!recipe.cost) {
    issues.missing()
  }
  const parsed = recipe.cost ? parseItemCost(recipe.cost, issues) : undefined
  const { min, max } = recipe
  const cost: TradeCost | undefined =
    parsed && min !== undefined && max !== undefined
      ? { ...parsed, count: numberOf('min', min), maxCount: numberOf('max', max) }
      : parsed
  return {
    kind: 'trade',
    output: result.id,
    outputCount: result.count,
    completeness: issues.completeness(),
    costs: cost ? [cost] : [],
  }
}

/**
 * Parses one NPC shop offer from its seller's file.
 *
 * @param entry - The NEU shop entry.
 * @param file - The seller's file.
 * @param report - Receives the offer when its result cannot be represented, and each
 * cost that cannot be.
 * @returns The offer, incomplete when it lists no cost or one that cannot be
 * represented, or `undefined` after reporting.
 */
function parseNpcOffer(entry: NeuNpcEntry, file: NeuItemFile, report: Report): UnnumberedRecipe | undefined {
  const result = parseCounted(entry.result ?? '')
  if (!result) {
    report('offer', `Offer result is not an item: ${String(entry.result)}`)
    return undefined
  }
  const { cost } = read(NpcRecipeSchema, entry)
  const issues = collectIssues(report)
  if (!cost?.length) {
    issues.missing()
  }
  const costs = parseCosts(cost ?? [], issues)
  return {
    kind: 'npc',
    output: result.id,
    outputCount: result.count,
    seller: {
      id: file.internalname,
      displayName: stripDecoration(file.displayname ?? file.internalname).replace(/\s+\(NPC\)$/i, ''),
    },
    completeness: issues.completeness(),
    costs,
  }
}

const COUNT_RANGE = /^x(\d+)-(\d+)$/i
const PERCENT = /^(\d+(?:\.\d+)?|\.\d+)%\s*(.*)$/

/**
 * Parses a drop's `chance` text, which NEU also uses for count ranges.
 *
 * @param text - The text without formatting codes; empty when the drop has none.
 * @returns The chance, with the counts of a range such as `x2-4` (a certain roll, which
 * drops none when the range starts at 0) or the qualifier that follows a percentage. An
 * empty text is an unknown chance, and anything else stays as written.
 */
function parseChance(
  text: string,
): Pick<StoredDropSource, 'chance'> & Partial<Pick<StoredDropSource, 'minCount' | 'maxCount' | 'qualifier'>> {
  const range = COUNT_RANGE.exec(text)
  if (range) {
    const minCount = Number(range[1])
    const maxCount = Number(range[2])
    if (maxCount >= 1 && minCount <= maxCount) {
      return { chance: { kind: 'parsed', percent: 100 }, minCount, maxCount }
    }
  }
  const match = PERCENT.exec(text)
  if (match && Number(match[1]) > 0) {
    return {
      chance: { kind: 'parsed', percent: Number(match[1]) },
      ...(match[2] && { qualifier: match[2] }),
    }
  }
  return { chance: text ? { kind: 'raw', text } : { kind: 'unknown' } }
}

/** A note that is only a count: `x1`, `x1-2`, `Drop Count: x2-3` or `Drop Count: x0-2`. */
const COUNT_NOTE = /^(?:Drop Count:\s*)?x(\d+)(?:-(\d+))?$/i

/**
 * Parses a drop note that gives the drop's count, such as `x1`, `x1-2` or
 * `Drop Count: x2-3`.
 *
 * @param note - The note without formatting codes.
 * @returns The counts, from 0 when a kill can drop none, or `undefined` when the note is
 * anything else.
 */
function parseCountNote(note: string): Pick<StoredDropSource, 'minCount' | 'maxCount'> | undefined {
  const match = COUNT_NOTE.exec(note.trim())
  if (!match) {
    return undefined
  }
  const minCount = Number(match[1])
  const maxCount = Number(match[2] ?? match[1])
  return Number.isSafeInteger(maxCount) && maxCount >= 1 && minCount <= maxCount ? { minCount, maxCount } : undefined
}

/**
 * Finds the note that gives a drop's count, which some drops use instead of the id.
 *
 * @param notes - The drop's notes without formatting codes.
 * @returns The note as written, its counts, and the other notes, or `undefined` when
 * no note is a count.
 */
function takeCountNote(notes: ReadonlyArray<string>):
  | {
      note: string
      counts: Pick<StoredDropSource, 'minCount' | 'maxCount'>
      rest: Array<string>
    }
  | undefined {
  for (const [index, note] of notes.entries()) {
    const counts = parseCountNote(note)
    if (counts) {
      return { note, counts, rest: notes.toSpliced(index, 1) }
    }
  }
  return undefined
}

/** The dash that starts a note of a list, such as ` - Catch with Lasso.` */
const LIST_DASH = /^\s*-\s*/

/**
 * Reads a drop's notes, one per entry. NEU writes a shard's as a dashed list and wraps a
 * long entry onto lines without a dash, which are joined back here, and the dashes dropped.
 * A line without one continues its sentence, so a full stop before it, as in `Zombie.` then
 * `Commander, or Zombie Lord.`, is a slip and goes, unless a parenthesis such as
 * `(Underwater)` follows. Notes that are no list stay as they are.
 *
 * @param notes - The drop's notes without formatting codes.
 */
function joinedNotes(notes: ReadonlyArray<string>): ReadonlyArray<string> {
  if (!notes.some((note) => LIST_DASH.test(note))) {
    return notes
  }
  const entries: Array<string> = []
  for (const line of notes) {
    const text = line.replace(LIST_DASH, '').trim()
    const last = LIST_DASH.test(line) ? undefined : entries.pop()
    if (last === undefined) {
      entries.push(text)
    } else {
      const start = text.startsWith('(') ? last : last.replace(/\.$/, '')
      entries.push(`${start} ${text}`)
    }
  }
  return entries
}

/**
 * The Griffin rarity each tier name prefix of a Mythological mob stands for, such as the
 * Stalwart Harpy for a Rare Griffin. A tier with none of these prefixes is dug up by a
 * Common Griffin, except the {@link MYTHIC_GRIFFIN_ONLY} mobs.
 */
const GRIFFIN_PREFIXES = [
  ['Blessed', 'UNCOMMON'],
  ['Stalwart', 'RARE'],
  ['Venerable', 'EPIC'],
  ['Exalted', 'LEGENDARY'],
  ['Empyrean', 'MYTHIC'],
] as const satisfies ReadonlyArray<readonly [string, Rarity]>

/**
 * The Mythological mobs whose one tier has no prefix, yet only a Mythic Griffin digs up.
 * NEU doesn't say so; the Mythic Griffin's lore count includes them.
 */
const MYTHIC_GRIFFIN_ONLY = new Set(['MANTICORE_MONSTER'])

/**
 * Names the Griffin rarity that digs up one tier of a Mythological mob. NEU states it only
 * through the tier's name: each Griffin rarity digs up its own tier of every Mythological
 * mob it unlocks, named by the prefix {@link GRIFFIN_PREFIXES} gives that rarity, so a tier
 * maps to exactly one rarity.
 *
 * @param file - The mob's file, whose lore gives its types.
 * @param displayName - The tier's shown name, such as `Blessed Minos Hunter`.
 * @returns A requirement line such as `Uncommon Griffin`, or `undefined` when the mob is
 * not Mythological.
 */
function griffinRequirement(file: NeuItemFile, displayName: string): string | undefined {
  const mythological = (file.lore ?? []).some((line) => mobTypeLine(stripColors(line))?.includes('Mythological'))
  if (!mythological) {
    return undefined
  }
  const rarity = MYTHIC_GRIFFIN_ONLY.has(file.internalname)
    ? 'MYTHIC'
    : (GRIFFIN_PREFIXES.find(([prefix]) => displayName.startsWith(`${prefix} `))?.[1] ?? 'COMMON')
  return `${rarityName(rarity)} Griffin`
}

/**
 * Drop table names NEU gets wrong, by mob item id: the name NEU gives, and the right one.
 * A correction applies only while NEU still gives the wrong name, so a fix upstream
 * retires it.
 */
const MOB_NAME_CORRECTIONS = new Map([
  // Named after another mob that has its own item.
  ['CRYPT_LURKER_MONSTER', { wrong: 'Crypt Dreadlord', right: 'Crypt Lurker' }],
  ['GLACITE_CAVER_MONSTER', { wrong: 'Glacite Mage', right: 'Glacite Caver' }],
  // Misspelt, where the mob's item has it right.
  ['ANGRY_ARCHEOLOGIST_MINIBOSS', { wrong: 'Angry Archeologist', right: 'Angry Archaeologist' }],
  ['AUTONULL_MONSTER', { wrong: 'dAutonull', right: 'Autonull' }],
  ['SPIDER_JOCKEY_MONSTER', { wrong: 'Spider Jokey', right: 'Spider Jockey' }],
  ['VOIDLING_RADICAL_MINIBOSS', { wrong: 'Voidgloom Radical', right: 'Voidling Radical' }],
  // The game shows these as their items do.
  ['FIREFOX_CREATURE', { wrong: 'Fox', right: 'Firefox' }],
  ['FROZEN_ADVENTURER_MINIBOSS', { wrong: 'Frozen Lost Adventurer', right: 'Frozen Adventurer' }],
])

/**
 * Item titles NEU gets wrong, corrected as {@link MOB_NAME_CORRECTIONS} corrects drop table
 * names. The Follower Soul's was copied from the Primal Soul, a different mob; its own drop
 * table and wiki link name it right.
 */
const ITEM_NAME_CORRECTIONS = new Map([
  ['FOLLOWER_SOUL_MINIBOSS', { wrong: 'Primal Soul (MINIBOSS)', right: 'Follower Soul (MINIBOSS)' }],
])

/** The name corrected for its item id, when `corrections` lists the id with that name. */
function corrected(
  corrections: ReadonlyMap<string, { wrong: string; right: string }>,
  id: string,
  name: string,
): string {
  const correction = corrections.get(id)
  return correction?.wrong === name ? correction.right : name
}

/** A mob kind ending a name, such as ` (Sea Creature)`, which the mob's item already states. */
const KIND_SUFFIX = new RegExp(`\\s*\\((?:${MOB_KINDS.join('|')})\\)$`, 'i')

/**
 * Parses one tier of a mob into its mob variant and a drop row per dropped item. Its shown
 * name is the drops entry's, trimmed and without a {@link KIND_SUFFIX}, unless
 * {@link MOB_NAME_CORRECTIONS} corrects it.
 *
 * @param recipe - The NEU drops entry.
 * @param tier - The entry's position among the file's drops entries. It is always part
 * of the mob id, so every tier of a multi-tier mob is a distinct mob.
 * @param file - The mob's file.
 * @param report - Receives each drop whose item cannot be represented.
 * @param warn - Receives each drop whose id and count note disagree; the drop is kept.
 * @returns The variant, and its drop rows in source order, each alternative after its
 * drop.
 */
function parseDrops(
  recipe: NeuDropsRecipe,
  tier: number,
  file: NeuItemFile,
  report: Report,
  warn: Warn,
): { variant: MobVariantRecord; drops: Array<StoredDropSource> } {
  const sourceName = stripDecoration(recipe.name ?? file.displayname ?? file.internalname)
    .trim()
    .replace(KIND_SUFFIX, '')
  const displayName = corrected(MOB_NAME_CORRECTIONS, file.internalname, sourceName)
  const griffin = griffinRequirement(file, displayName)
  const variant = {
    id: mobId(file.internalname, tier),
    itemId: file.internalname,
    displayName,
    ...(recipe.level !== undefined && { level: recipe.level }),
    ...(recipe.panorama !== undefined && { islandId: recipe.panorama }),
    requirements: [...(recipe.extra ?? []).map(stripColors), ...(griffin ? [griffin] : [])],
  }

  const drops = (recipe.drops ?? [])
    .flatMap((drop) => [drop, ...(drop.alternatives ?? [])])
    .flatMap((drop): Array<StoredDropSource> => {
      const counted = parseCounted(drop.id)
      if (!counted) {
        report('drop', `Drop is not an item id with a positive whole count: ${String(drop.id)}`)
        return []
      }
      const { chance, extra } = read(DropSchema, drop)
      const notes = (extra ?? []).map(stripColors)
      const countNote = takeCountNote(notes)
      const fromId = { minCount: counted.count, maxCount: counted.count }
      // An id's count of one is NEU's default, so a count note gives the real count and
      // goes. Any other count stands, and the notes stay as written.
      const fromNote = counted.count === 1 ? countNote : undefined
      if (
        countNote &&
        !fromNote &&
        (countNote.counts.minCount !== counted.count || countNote.counts.maxCount !== counted.count)
      ) {
        warn(
          `Drop count note ${countNote.note.trim()} disagrees with the id's count, which is kept: ${String(drop.id)}`,
        )
      }
      return [
        {
          item: counted.id,
          mob: variant.id,
          ...(fromNote?.counts ?? fromId),
          ...parseChance(stripColors(chance ?? '').trim()),
          notes: joinedNotes(fromNote?.rest ?? notes),
        },
      ]
    })
  return { variant, drops }
}

/**
 * Reads where an NPC stands. Only the file of an item the core categorises as an NPC is
 * read, whatever its id, since NEU files a mayor among the monsters. A mob's island is its
 * drops entries' `panorama`, so the few mob files that give an island too are not read.
 *
 * @param file - An item file.
 * @param item - The item it gives.
 * @returns The NPC's island, with its coordinates when the file gives all three, or
 * `undefined` when the item is no NPC or the file gives no island.
 */
function npcOf(file: NeuItemFile, item: SourceItem): UnnamedPlace | undefined {
  const { island: islandId, x, y, z } = file
  if (islandId === undefined || itemCategory(item) !== 'npc') {
    return undefined
  }
  const placed = typeof x === 'number' && typeof y === 'number' && typeof z === 'number'
  return { id: item.id, islandId: textOf('island', islandId), ...(placed && { coordinates: { x, y, z } }) }
}

/**
 * Reads the pet type and rarity from an item's NBT.
 *
 * @remarks
 * NEU stores `petInfo` as JSON inside a quoted SNBT string, so its quotes arrive
 * backslash-escaped.
 *
 * @param nbttag - The item's NBT in Minecraft's stringified form.
 * @returns The type, and the tier when it names a rarity, or `undefined` when the NBT
 * holds no readable `petInfo` with a type.
 */
function petInfoOf(nbttag: string): { type: string; tier?: Rarity } | undefined {
  const quoted = /\bpetInfo:"((?:[^"\\]|\\.)*)"/.exec(nbttag)?.[1]
  if (quoted === undefined) {
    return undefined
  }
  let info: unknown
  try {
    info = JSON.parse(quoted.replaceAll(/\\(.)/g, '$1'))
  } catch {
    return undefined
  }
  if (typeof info !== 'object' || info === null || !('type' in info)) {
    return undefined
  }
  const { type } = info
  if (typeof type !== 'string' || type === '') {
    return undefined
  }
  const tier = 'tier' in info ? info.tier : undefined
  const rarity = RARITIES.find((rarity) => rarity !== 'UNKNOWN' && rarity === tier)
  return { type, ...(rarity && { tier: rarity }) }
}

/**
 * Parses one NEU item file.
 *
 * @param json - The content of the file, from {@link itemFileOf}.
 * @returns The item the file describes, the recipes it lists, and what was left out.
 * @throws Error when an entry of `recipes` is `null`, or when a field that the item, a kept
 * recipe, a mob variant, a kept drop or the NPC takes its value from has a shape that can't
 * give it. So a file that {@link itemFileOf} accepts can still be refused here.
 */
export function parseFile(json: NeuItemFile): ParsedFile {
  const rawName = json.displayname ?? json.internalname
  const lore = json.lore ?? []
  const skipped: Array<Skip> = []
  const report: Report = (kind, reason) => skipped.push({ kind, reason })
  const warnings: Array<string> = []
  const warn: Warn = (warning) => warnings.push(warning)

  const entries = (json.recipes ?? []).map(recipeOf)
  const parseRecipe = (recipe: (typeof entries)[number]): UnnumberedRecipe | undefined => {
    switch (recipe.type) {
      case 'drops':
        // Drop sources, not recipes; parsed below.
        return undefined
      case 'crafting':
        return parseCraft(recipe, json, report)
      case 'forge':
        return parseForge(recipe, json, report)
      case 'katgrade':
        return parseKat(recipe, report)
      case 'trade':
        return parseTrade(recipe, report)
      case 'npc_shop':
        return parseNpcOffer(recipe, json, report)
      case 'unsupported':
        report('recipe', `Recipe type is not supported: ${recipe.given}`)
        return undefined
    }
  }
  // `crafttext` is the unlock requirement of this file's item. An NPC offer is for
  // another item, so it gets none.
  const recipes = [
    ...(json.recipe ? [parseCraft(legacyCraftOf(json.recipe), json, report)] : []),
    ...entries.flatMap((recipe) => parseRecipe(recipe) ?? []),
  ].map((recipe): UnnumberedRecipe =>
    json.crafttext && recipe.kind !== 'npc'
      ? { ...recipe, unlockText: stripColors(textOf('crafttext', json.crafttext)) }
      : recipe,
  )

  const mobs = entries
    .filter((recipe) => recipe.type === 'drops')
    .map((recipe, tier) => parseDrops(recipe, tier, json, report, warn))

  // A pet's name starts with a level placeholder; rarity is its own field. A pet is
  // recognized only when that placeholder and its NBT agree.
  const plainName = corrected(ITEM_NAME_CORRECTIONS, json.internalname, stripDecoration(rawName))
  const hasPetName = PET_LEVEL_PREFIX.test(plainName)
  const pet = hasPetName ? petInfoOf(String(json.nbttag ?? '')) : undefined
  const loreRarity = deriveRarity(lore, rawName)
  const item: SourceItem = {
    id: json.internalname,
    displayName: plainName.replace(PET_LEVEL_PREFIX, ''),
    // Some pets' lore names no rarity; their NBT still does.
    rarity: loreRarity === 'UNKNOWN' ? (pet?.tier ?? loreRarity) : loreRarity,
    lore: lore.map(stripDecoration),
    wikiLinks: (json.info ?? []).flatMap((link) => {
      const text = String(link)
      if (isWebAddress(text)) {
        return [textOf('wiki link', link)]
      }
      // An empty entry is NEU's way of listing no link; nothing is left out.
      if (link !== '') {
        report('link', `Wiki link is not a web address: ${text}`)
      }
      return []
    }),
    ...(pet && { petType: pet.type }),
  }
  const npc = npcOf(json, item)

  return {
    recipes,
    mobVariants: mobs.map(({ variant }) => variant),
    dropSources: mobs.flatMap(({ drops }) => drops),
    ...(npc && { npc }),
    skipped,
    warnings,
    item,
  }
}
