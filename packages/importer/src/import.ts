import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import {
  bookName,
  completenessOf,
  ItemRecipeSchema,
  MetaSchema,
  SCHEMA_VERSION,
  unplacedSourceLines,
} from '@r0cksolid/emerald-core'
import type { CoverageEntry, Meta, RecipeIssue, RecipeKind, HypixelRelease } from '@r0cksolid/emerald-core'
import { MobVariantRecordSchema, StoredDropSourceSchema } from '@r0cksolid/emerald-core/mobs'
import { NpcRecordSchema } from '@r0cksolid/emerald-core/npcs'
import type { Icon, IconsData } from '@r0cksolid/emerald-icons'
import type { MinecraftRelease } from './sources/minecraft/jar.ts'
import type { Resources } from './sources/minecraft/resources.ts'
import type { UnifontBitmaps, UnifontRelease } from './sources/minecraft/unifont.ts'
import { resolveIcon } from './icons/icons.ts'
import type { IconResolution } from './icons/icons.ts'
import { createManifest, RENDERER } from './icons/manifest.ts'
import type { IconManifest } from './icons/manifest.ts'
import { digitTable, displayIcons, glyphTable } from './icons/display-icons.ts'
import { fontDigits, fontGlyphs } from './sources/minecraft/glyphs.ts'
import { misfit } from './shared/checked.ts'
import { parseJsonText } from './shared/json.ts'
import type { Json } from './shared/json.ts'
import { readAnvil } from './sources/wiki/anvil.ts'
import { readBrewing } from './sources/wiki/brewing.ts'
import { readDungeonLoot } from './sources/wiki/dungeon-loot.ts'
import { readFloorXp } from './sources/wiki/floor-xp.ts'
import { readKuudraLoot } from './sources/wiki/kuudra-loot.ts'
import { COLLECTION_AGGREGATES, collectionsOf } from './sources/collections.ts'
import type { CollectionsSource } from './sources/collections.ts'
import { mobHealthOf } from './sources/wiki/mob-health.ts'
import type { MobHealthSource } from './sources/wiki/mob-health.ts'
import { petRecordsOf, readPetNums, unusableUpgrades } from './sources/neu/pets.ts'
import { readGreenhouse } from './sources/greenhouse.ts'
import { islandName, readIslands } from './sources/neu/islands.ts'
import { readCatacombs } from './sources/neu/leveling.ts'
import { readMinedBlocks } from './sources/neu/mined-blocks.ts'
import { readShards } from './sources/shards.ts'
import { readSlayers } from './sources/neu/slayers.ts'
import { skillActionsOf } from './sources/skill-actions.ts'
import type { SkillActionsSource } from './sources/skill-actions.ts'
import type { ImportData } from './data-files.ts'
import { byCheckout } from './data-sources.ts'
import type { CheckoutSourceId } from './data-sources.ts'
import { statTable } from './sources/neu/stat-table.ts'
import { isLevelledBook } from './sources/neu/family.ts'
import { SourceItemSchema, itemRecordsOf, loreRecordOf } from './sources/neu/items.ts'
import { itemFileOf, parseFile } from './sources/neu/neu.ts'
import type { ParsedFile, UnnumberedRecipe } from './sources/neu/neu.ts'
import type { WikiPage, WikiReader } from './sources/wiki/wiki.ts'
import { errorMessage } from './shared/errors.ts'

/** A source checkout, and the revision and commit date it holds; meta records both. */
export type Checkout = {
  directory: string
  revision: string
  commitDate: string
}

/**
 * The pinned Minecraft release whose jar and official pack resolve the build recipes, and
 * the release's Unifont, the font's fallback for symbols neither draws.
 */
export type MinecraftSource = {
  release: MinecraftRelease
  official: { pin: HypixelRelease; resources: Resources }
  unifont: { pin: UnifontRelease; bitmaps: UnifontBitmaps }
}

/**
 * Everything an import reads, by source: one {@link Checkout} per checkout source of the
 * registry, so a new checkout source fails to compile wherever the checkouts are built by
 * hand.
 *
 * @remarks
 * From the NEU checkout it reads item files from `items/`, pet values from
 * `constants/petnums.json`, island names from `constants/islands.json`, shard item ids
 * from `constants/attribute_shards.json`, slayers from `constants/leveling.json` and
 * `constants/misc.json`, see {@link readSlayers}, the Catacombs level curve from
 * `constants/leveling.json`, and mined blocks from `mining/blocks/`, see
 * {@link readMinedBlocks}. The SkyShards checkout's shard records are
 * checked against NEU's shard constants and items, see {@link readShards}; the
 * SkyShards-Greenhouse checkout's plants against NEU's items, see {@link readGreenhouse}.
 */
export type ImportSources = {
  readonly [id in CheckoutSourceId]: Checkout
} & {
  /** What pictures the items and draws their text; see {@link MinecraftSource}. */
  readonly minecraft: MinecraftSource
  /**
   * Where the records of the collection items come from; see {@link collectionsOf}.
   */
  readonly collections: CollectionsSource
  /**
   * Where the records of the skill actions come from; see {@link skillActionsOf}.
   */
  readonly skillActions: SkillActionsSource
  /**
   * Reads the wiki's pages. The import asks for them, because which pages it needs depends
   * on NEU's items; meta records the revision of each page it was given.
   */
  readonly wiki: WikiReader
  /**
   * Where the health of the mob variants comes from; see {@link mobHealthOf}.
   */
  readonly mobHealth: MobHealthSource
}

/**
 * Orders text by UTF-16 code unit, so the order never depends on the machine's locale.
 *
 * @param a - The text that sorts first when the result is negative.
 * @param b - The text it is compared with.
 * @returns A negative, zero, or positive number, as `Array.prototype.sort` expects.
 */
const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/**
 * Gives each recipe its `<output>:<kind>:<ordinal>` id, counting per output and kind in
 * the order given.
 *
 * @param recipes - The recipes in the order that decides their ordinals.
 * @returns The same recipes with ids, in the same order.
 */
function numberRecipes<Unnumbered extends UnnumberedRecipe>(
  recipes: ReadonlyArray<Unnumbered>,
): Array<Unnumbered & { id: string }> {
  const next = new Map<string, number>()
  return recipes.map((recipe) => {
    const prefix = `${recipe.output}:${recipe.kind}`
    const ordinal = next.get(prefix) ?? 0
    next.set(prefix, ordinal + 1)
    return { ...recipe, id: `${prefix}:${ordinal}` }
  })
}

/**
 * Marks a recipe incomplete for each item cost whose id has no item file.
 *
 * @remarks
 * Only the whole import knows every item, so this runs after the files are parsed. The
 * cost stays in `costs`, so its quantity can still be shown; its issues follow the ones
 * found while parsing.
 *
 * @param recipe - A parsed recipe.
 * @param hasItemFile - Whether an item id has an item file.
 * @returns The recipe, with an `unknown-item` issue per such cost.
 */
function withUnknownItems(recipe: UnnumberedRecipe, hasItemFile: (id: string) => boolean): UnnumberedRecipe {
  const unknown = recipe.costs.flatMap((cost): Array<RecipeIssue> =>
    cost.kind === 'item' && !hasItemFile(cost.id)
      ? [
          {
            kind: 'unknown-item',
            id: cost.id,
            ...('slot' in cost && { slot: cost.slot }),
          },
        ]
      : [],
  )
  if (unknown.length === 0) {
    return recipe
  }
  const { completeness } = recipe
  const parsedIssues = completeness.status === 'incomplete' ? completeness.issues : []
  return {
    ...recipe,
    completeness: completenessOf([...parsedIssues, ...unknown]),
  }
}

/**
 * Drops each recipe equal to an earlier one, which NEU gives by listing it twice: in a file's
 * `recipe` and its `recipes`, or as offers that write one count two ways (`X` and `X:1`).
 * Parsing gives equal counts one form and every record one key order, so equal recipes have
 * equal JSON.
 */
function withoutRepeats(recipes: ReadonlyArray<UnnumberedRecipe>): Array<UnnumberedRecipe> {
  const byText = new Map(recipes.map((recipe) => [JSON.stringify(recipe), recipe]))
  return [...byText.values()]
}

/** An NPC's record before its island is named. */
const UnnamedPlaceSchema = NpcRecordSchema.omit({ island: true })

/**
 * Checks everything one file contributes, so nothing invalid is ever written.
 *
 * @remarks
 * NEU files are unvalidated, so a wrong-typed field can pass through a parser without a
 * throw. A recipe has no id yet, since ordinals span files; a stand-in takes its place,
 * which loses nothing because the importer builds every id itself.
 *
 * @param parsed - What the file contributes.
 * @returns The first record that does not fit the model and why, or `undefined`.
 */
function findMisfit(parsed: ParsedFile): string | undefined {
  return [
    misfit(SourceItemSchema, parsed.item, `Item ${parsed.item.id}`),
    ...parsed.recipes.map((recipe) =>
      misfit(ItemRecipeSchema, { ...recipe, id: 'unnumbered' }, `A ${recipe.kind} recipe for ${recipe.output}`),
    ),
    ...parsed.mobVariants.map((variant) => misfit(MobVariantRecordSchema, variant, `The mob variant ${variant.id}`)),
    ...parsed.dropSources.map((source) =>
      misfit(StoredDropSourceSchema, source, `The drop of ${source.item} by ${source.mob}`),
    ),
    parsed.npc && misfit(UnnamedPlaceSchema, parsed.npc, `The place of NPC ${parsed.npc.id}`),
  ].find((problem) => problem !== undefined)
}

/**
 * Counts what the data files hold, as the meta records it. The meta writer and the write
 * gate both use it, so a meta whose counts disagree with the records cannot be written.
 *
 * @param data - The records to count.
 * @returns The meta's `counts`.
 */
export function dataCounts({
  items,
  greenhouse,
  levels,
  loot,
  shards,
  npcs,
  pets,
  recipes,
  mobs,
  icons,
}: Omit<ImportData, 'meta'>): Meta['counts'] {
  const all = [...recipes.recipes, ...pets.upgrades, ...npcs.offers]
  const countOf = (kind: RecipeKind) => all.filter((recipe) => recipe.kind === kind).length
  const pictures = Object.values(icons.icons)
  const iconsOf = (kind: Icon['kind']) => pictures.filter((icon) => icon.kind === kind).length
  return {
    items: items.items.length,
    dropSources: mobs.drops.length,
    shards: shards.shards.length,
    collections: items.collections.length,
    minedBlocks: items.minedBlocks.length,
    skillActions: levels.skillActions.length,
    chestLoot: loot.rows.length,
    mutations: greenhouse.mutations.length,
    // Spelled out so a new recipe kind fails to compile here.
    recipes: {
      craft: countOf('craft'),
      forge: countOf('forge'),
      kat: countOf('kat'),
      anvil: countOf('anvil'),
      brew: countOf('brew'),
      npc: countOf('npc'),
      trade: countOf('trade'),
    },
    incompleteRecipes: all.filter((recipe) => recipe.completeness.status === 'incomplete').length,
    icons: {
      generated: iconsOf('generated'),
      head: iconsOf('head'),
      none: iconsOf('none'),
    },
  }
}

/**
 * Builds the meta that is written next to the data files.
 *
 * @param data - The records to count.
 * @param sources - Where its data comes from; meta records each source's pin.
 * @param importedAt - When the import ran.
 * @param skipped - Everything the import left out.
 * @param resourcePins - The pins of the Hypixel resources its collection and skill action
 * records come from, and the wiki pages it read. They are passed apart from `sources`
 * because a served resource has no pin until {@link collectionsOf} or {@link skillActionsOf}
 * reads it, and the wiki none until a page is asked for.
 * @returns The meta, with its counts from {@link dataCounts}.
 */
function describeData(
  data: Omit<ImportData, 'meta'>,
  sources: ImportSources,
  importedAt: string,
  skipped: ReadonlyArray<CoverageEntry>,
  resourcePins: Pick<Meta, 'collections' | 'itemsResource' | 'wiki'>,
): Meta {
  return {
    schemaVersion: SCHEMA_VERSION,
    ...byCheckout(['revision', 'commitDate'], ({ id }, key) => sources[id][key]),
    importedAt,
    minecraft: sources.minecraft.release,
    unifont: sources.minecraft.unifont.pin,
    hypixel: sources.minecraft.official.pin,
    ...resourcePins,
    counts: dataCounts(data),
    skipped,
  }
}

/**
 * NEU item files that are no items: two of its GUI's buttons and two test entries. No
 * player can hold one, and nothing gives or uses it.
 */
const NON_ITEMS: ReadonlySet<string> = new Set([
  'MAXED_ENCHANT_BOOK',
  'SKYBLOCK_MENU',
  'SWAPPABLE_PREVIEW',
  'TEST_BUCKET_PLEASE_IGNORE',
])

/** Whether a file stands for no item: one of {@link NON_ITEMS} or a collection aggregate. */
const isNoItem = (id: string) => NON_ITEMS.has(id) || COLLECTION_AGGREGATES.has(id)

/**
 * Crafts NEU still has that the game removed, by output, with what each takes in all to make
 * one book. In SkyBlock 0.20.1 the game "Removed old Enchanted Book recipes for enchantments
 * obtainable through the Enchantment Table", as the community wiki's Enchantments page
 * (https://hypixelskyblock.minecraft.wiki/w/Special:PermanentLink/901502) says, and the
 * Table gives the enchantment of each of these books at its level. {@link removedCraftsOf}
 * fails once NEU corrects one.
 */
const REMOVED_CRAFTS: ReadonlyMap<string, Readonly<Record<string, number>>> = new Map([
  ['LIFE_STEAL;2', { PAPER: 6, 'GOLDEN_APPLE-1': 2 }],
  ['LUCK;4', { PAPER: 24, RABBIT_HIDE: 8 }],
  ['POWER;4', { PAPER: 24, BONE: 40 }],
  ['VENOMOUS;4', { PAPER: 24, ENCHANTED_SPIDER_EYE: 8 }],
])

/**
 * Finds the crafts of {@link REMOVED_CRAFTS} among a checkout's files, to leave out.
 *
 * @returns The crafts, each with the file it is in.
 * @throws Error when a listed item no longer has exactly the listed craft, so that an entry
 * hides only the recipe it was written for. An item the checkout lacks has none to hide.
 */
function removedCraftsOf(parsed: ReadonlyArray<ParsedFile & { file: string }>): ReadonlyMap<UnnumberedRecipe, string> {
  return new Map(
    [...REMOVED_CRAFTS].flatMap(([output, takes]) => {
      if (!parsed.some(({ item }) => item.id === output)) {
        return []
      }
      const crafts = parsed.flatMap(({ file, recipes }) =>
        recipes.flatMap((recipe) =>
          recipe.kind === 'craft' && recipe.output === output ? [[recipe, file] as const] : [],
        ),
      )
      const taken: Record<string, number> = {}
      for (const { id, count } of crafts.flatMap(([{ costs }]) => costs)) {
        taken[id] = (taken[id] ?? 0) + count
      }
      if (
        crafts.length !== 1 ||
        crafts.some(([{ outputCount }]) => outputCount !== 1) ||
        !isDeepStrictEqual(taken, takes)
      ) {
        throw new Error(
          `NEU no longer has the craft of ${output} that REMOVED_CRAFTS leaves out. Check whether the game has one, then correct or remove its entry.`,
        )
      }
      return crafts
    }),
  )
}

/** Above this share of failed item files, the importer or the checkout is broken. */
const MAX_FAILED_FILE_RATIO = 0.1

/**
 * An item file with what it contributes, or with why it could not be imported. Its raw
 * lore, with formatting codes, is kept for the stat table's colours.
 */
type FileResult = { file: string } & (
  | {
      parsed: ParsedFile
      resolution: IconResolution
      rawLore: ReadonlyArray<string>
    }
  | { failure: string }
)

/**
 * Reads and parses one item file.
 *
 * @param itemsDirectory - The checkout's `items/` directory.
 * @param name - The file to read from it.
 * @param source - Resolves official build recipes from verified resources.
 * @returns What the file contributes, or the failure when it cannot be read, is not
 * JSON, has another shape than the importer reads, or yields a record that does not fit
 * the model. A file that fails contributes nothing, and it never makes this function throw.
 */
async function importFile(itemsDirectory: string, name: string, source: MinecraftSource): Promise<FileResult> {
  const file = `items/${name}`

  let content: Json
  try {
    content = parseJsonText(await readFile(join(itemsDirectory, name), 'utf8'))
  } catch (error) {
    return { file, failure: `Cannot be read as JSON: ${errorMessage(error)}` }
  }
  try {
    const json = itemFileOf(content)
    const parsed = parseFile(json)
    const failure = findMisfit(parsed)
    return failure === undefined
      ? {
          file,
          parsed,
          resolution: resolveIcon(json, source.official.resources),
          rawLore: json.lore ?? [],
        }
      : { file, failure }
  } catch (error) {
    return { file, failure: errorMessage(error) }
  }
}

/** A finished import: the data files' records, and what the build needs beside them. */
export type ImportResult = ImportData & {
  /** Validated build-only resolutions; not serialized into the icons' data. */
  resolvedIcons: Map<string, IconResolution>
  /** Build-only recipes used to produce the finished display PNGs. */
  iconManifest: IconManifest
  /** Printed for the operator, not written. */
  warnings: Array<ImportWarning>
}

/** A source fact that disagrees where the import kept the record, and its file. */
export type ImportWarning = { file: string; reason: string }

/**
 * Imports a NEU repository checkout into the records of each data file, and their meta.
 *
 * @remarks
 * It records facts and selects nothing: every recipe and offer is kept, once if NEU
 * repeats it, except the crafts of {@link REMOVED_CRAFTS} and the Kat upgrades that
 * {@link unusableUpgrades} finds, and whatever cannot be represented is listed in
 * `meta.skipped`. One policy covers every way a file can go
 * wrong: it is left out whole and listed, whether it cannot be read, has another shape
 * than the importer reads, or yields a record that does not fit the model. A fault in the
 * importer itself shows up as many failed files, which the ratio below rejects. The item
 * files of {@link COLLECTION_AGGREGATES} and {@link NON_ITEMS} are left out unlisted, since
 * they are no items.
 * Nothing is written here, so a rejected import leaves an existing snapshot untouched.
 * The same input gives the same records.
 *
 * @param sources - What the import reads; see {@link ImportSources}.
 * @param importedAt - When the import ran, as meta records it.
 * @returns The validated records of each data file.
 * @throws Error when no item file can be imported, when more than
 * {@link MAX_FAILED_FILE_RATIO} of them fail, when two files name the same item, when a
 * levelled book's lore breaks the layout its name is read from or holds a source line with
 * no place, when a pet's placeholder has no value in petnums or a petnums entry is used by
 * no pet, when NEU does not name an NPC's or a mob's island, when NEU has changed or dropped
 * a craft of {@link REMOVED_CRAFTS}, when NEU's slayer constants break a rule {@link readSlayers}
 * names, when the SkyShards or SkyShards-Greenhouse data does not match NEU, when the
 * collections or items resource or the wiki's tables of mobs are unusable, when a wiki page
 * it needs is missing or unreadable, as {@link readAnvil} says of an enchantment's,
 * {@link readBrewing} of the potions', {@link readDungeonLoot} and {@link readKuudraLoot} of
 * the chests' and {@link readFloorXp} of the floors', or when the mining blocks directory is missing or one
 * of its files is malformed.
 */
export async function importDirectory(sources: ImportSources, importedAt: string): Promise<ImportResult> {
  const { neu, skyshards, 'skyshards-greenhouse': greenhouse, minecraft, collections, skillActions } = sources
  const wikiPages: Array<WikiPage> = []
  const wiki: WikiReader = async (requests) => {
    const pages = await sources.wiki(requests)
    wikiPages.push(...pages)
    return pages
  }
  const itemsDirectory = join(neu.directory, 'items')
  const names = (await readdir(itemsDirectory)).filter((name) => name.endsWith('.json')).sort()
  // One at a time, which keeps a checkout of thousands of files within the open-file
  // limit without a pool; the clone takes longer than these reads.
  const read: Array<FileResult> = []
  for (const name of names) {
    read.push(await importFile(itemsDirectory, name, minecraft))
  }
  // A file that is no item is left out as if it were never read.
  const results = read.filter((result) => !('parsed' in result && isNoItem(result.parsed.item.id)))

  const parsed = results.flatMap((result) =>
    'parsed' in result ? { file: result.file, rawLore: result.rawLore, ...result.parsed } : [],
  )
  const failed = results.flatMap((result) => ('failure' in result ? result : []))
  if (parsed.length === 0) {
    throw new Error(`No item file could be imported from ${itemsDirectory}.`)
  }
  if (failed.length / names.length > MAX_FAILED_FILE_RATIO) {
    throw new Error(
      [
        `${failed.length} of ${names.length} item files failed, which is more than the importer accepts:`,
        ...failed.map(({ file, failure }) => `- ${file}: ${failure}`),
      ].join('\n'),
    )
  }

  const itemIds = new Set<string>()
  for (const { item } of parsed) {
    // Lookups are by id, so a second item would hide the first. Neither file is the
    // wrong one, so this is not a failure of one file.
    if (itemIds.has(item.id)) {
      throw new Error(`Item id ${item.id} is taken twice.`)
    }
    itemIds.add(item.id)
    // A book's in-game name is read from its lore, so a changed layout must not
    // silently rename every book.
    if (isLevelledBook(item) && !bookName(item.id, item.lore)) {
      throw new Error(
        `Enchanted book ${item.id} lacks the expected lore: "Combinable in Anvil", a blank line, then its name and level. Its id must also give a level from 1 to 3999.`,
      )
    }
  }

  // A source line left out would silently lose a way, so a person places it, and sees
  // every such line at once rather than one per import.
  const unplaced = parsed.flatMap(({ item }) =>
    isLevelledBook(item) ? unplacedSourceLines(item.lore).map((line) => `- ${item.id}: ${line}`) : [],
  )
  if (unplaced.length > 0) {
    throw new Error(
      [
        'These enchanted book source lines do not parse, or name a source missing from SOURCE_PLACES in packages/core/src/ways/sources.ts:',
        ...unplaced,
      ].join('\n'),
    )
  }

  const items = parsed.map(({ item }) => item)
  const shards = await readShards(skyshards.directory, neu.directory, itemIds)
  const greenhouseRecords = await readGreenhouse(
    greenhouse.directory,
    new Map(parsed.map(({ item }) => [item.id, item.lore])),
  )
  const islands = await readIslands(neu.directory)
  const places = parsed.flatMap(({ npc }) =>
    npc ? [{ ...npc, island: islandName(islands, npc.islandId, `NPC ${npc.id}`) }] : [],
  )
  const slayers = await readSlayers(neu.directory, itemIds)
  const catacombs = await readCatacombs(neu.directory)
  const anvil = await readAnvil(items, wiki)
  const brews = await readBrewing(items, wiki)
  const lootRows = [...(await readDungeonLoot(items, wiki)), ...(await readKuudraLoot(items, wiki))]
  const floorXp = await readFloorXp(wiki)
  const mobHealth = mobHealthOf(
    sources.mobHealth,
    parsed
      .flatMap((file) => file.mobVariants)
      .map(({ islandId, requirements, ...variant }) => ({
        ...variant,
        ...(islandId !== undefined && {
          island: islandName(islands, islandId, `mob variant ${variant.id}`),
          islandId,
        }),
        requirements,
      })),
    items,
  )
  const pets = petRecordsOf(items, await readPetNums(neu.directory))

  // A recipe or drop is looked up by its item, so one whose item has no item file could
  // never be shown. NEU's coins are the usual case: mobs drop them, and no item exists.
  const hasItemFile = (id: string) => itemIds.has(id)
  const gathered = collectionsOf(collections, hasItemFile)
  const mined = await readMinedBlocks(neu.directory, hasItemFile)
  const experience = skillActionsOf(skillActions, hasItemFile)
  const orphans = parsed.flatMap(({ file, recipes, dropSources }) => [
    ...recipes
      .filter((recipe) => !hasItemFile(recipe.output))
      .map((recipe): CoverageEntry =>
        recipe.kind === 'npc'
          ? {
              kind: 'offer',
              file,
              reason: `Offer is for an item that has no item file: ${recipe.output}`,
            }
          : {
              kind: 'recipe',
              file,
              reason: `Recipe is for an item that has no item file: ${recipe.output}`,
            },
      ),
    ...dropSources
      .filter((source) => !hasItemFile(source.item))
      .map((source): CoverageEntry => ({
        kind: 'drop',
        file,
        reason: `Drop is of an item that has no item file: ${source.item}`,
      })),
  ])
  const removedCrafts = removedCraftsOf(parsed)
  const unusableKat = unusableUpgrades(
    parsed
      .flatMap((file) => file.recipes)
      .filter((recipe) => recipe.kind === 'kat')
      .filter((recipe) => hasItemFile(recipe.output)),
    pets,
    items,
  )
  const unnumbered = withoutRepeats([
    ...parsed
      .flatMap((file) => file.recipes)
      .flatMap((recipe) =>
        hasItemFile(recipe.output) && !removedCrafts.has(recipe) && !unusableKat.has(recipe)
          ? [withUnknownItems(recipe, hasItemFile)]
          : [],
      ),
    ...anvil.recipes,
    ...brews,
  ])

  // Offers for one output come from many seller files, so file order cannot number
  // them. Sorting by seller and then cost keeps an offer's ordinal until that output's
  // own offers change. Costs compare as their JSON text, which the fixed key order of
  // a cost makes stable; any total order would do.
  const offers = unnumbered
    .filter((recipe) => recipe.kind === 'npc')
    .sort(
      (a, b) =>
        compareText(a.output, b.output) ||
        compareText(a.seller.id, b.seller.id) ||
        compareText(JSON.stringify(a.costs), JSON.stringify(b.costs)),
    )

  const resolvedIcons = new Map<string, IconResolution>(
    results.flatMap<readonly [string, IconResolution]>((result) =>
      'parsed' in result ? [[result.parsed.item.id, result.resolution]] : [],
    ),
  )
  const iconManifest = createManifest(
    parsed.map(({ item }) => item.id),
    resolvedIcons,
    {
      neuRevision: neu.revision,
      minecraft: minecraft.release,
      hypixel: minecraft.official.pin,
    },
    minecraft.unifont.pin,
    {
      renderer: RENDERER,
      glyphs: fontGlyphs(
        minecraft.official.resources,
        minecraft.unifont.bitmaps,
        parsed.flatMap(({ item }) => [item.displayName, ...item.lore]),
      ),
      digits: fontDigits(minecraft.official.resources, minecraft.unifont.bitmaps),
    },
  )
  const mapped = displayIcons(iconManifest)
  const icons: IconsData = {
    schemaVersion: SCHEMA_VERSION,
    icons: Object.fromEntries(
      items.map(({ id }) => {
        const icon = mapped.get(id)
        if (!icon) {
          throw new Error(`Missing display mapping for ${id}.`)
        }
        return [id, icon]
      }),
    ),
    glyphs: glyphTable(iconManifest),
    digits: digitTable(iconManifest),
  }
  const { stats, skipped: statCoverage } = statTable(parsed, icons.glyphs)

  const skipped: Array<CoverageEntry> = [
    ...failed.map(({ file, failure }) => ({
      kind: 'file' as const,
      file,
      reason: failure,
    })),
    ...parsed.flatMap(({ file, skipped: entries }) => entries.map(({ kind, reason }) => ({ kind, file, reason }))),
    ...orphans,
    ...[...removedCrafts].map(([{ output }, file]) => ({
      kind: 'recipe' as const,
      file,
      reason: `The game removed the craft of this book: ${output}`,
    })),
    ...parsed.flatMap(({ file, recipes }) =>
      recipes.flatMap((recipe): Array<CoverageEntry> => {
        const reason = unusableKat.get(recipe)
        return reason === undefined ? [] : [{ kind: 'recipe', file, reason }]
      }),
    ),
    ...statCoverage,
    ...gathered.skipped,
    ...mined.skipped,
    ...experience.skipped,
    ...anvil.skipped,
    ...mobHealth.skipped,
  ]
  const data: Omit<ImportData, 'meta'> = {
    items: {
      schemaVersion: SCHEMA_VERSION,
      items: itemRecordsOf(items),
      collections: gathered.collections,
      minedBlocks: mined.minedBlocks,
    },
    lore: { schemaVersion: SCHEMA_VERSION, lore: items.map(loreRecordOf), stats },
    greenhouse: { schemaVersion: SCHEMA_VERSION, ...greenhouseRecords },
    levels: {
      schemaVersion: SCHEMA_VERSION,
      slayers,
      catacombs,
      floorXp,
      skillActions: experience.skillActions,
    },
    loot: { schemaVersion: SCHEMA_VERSION, rows: lootRows },
    shards: { schemaVersion: SCHEMA_VERSION, shards },
    npcs: { schemaVersion: SCHEMA_VERSION, places, offers: numberRecipes(offers) },
    pets: {
      schemaVersion: SCHEMA_VERSION,
      pets,
      upgrades: numberRecipes(unnumbered.filter((recipe) => recipe.kind === 'kat')),
    },
    recipes: {
      schemaVersion: SCHEMA_VERSION,
      recipes: numberRecipes(unnumbered.filter((recipe) => recipe.kind !== 'kat' && recipe.kind !== 'npc')),
    },
    mobs: {
      schemaVersion: SCHEMA_VERSION,
      variants: mobHealth.variants,
      drops: parsed.flatMap((file) => file.dropSources).filter((source) => hasItemFile(source.item)),
    },
    icons,
  }
  const meta = describeData(data, sources, importedAt, skipped, {
    collections: gathered.pin,
    itemsResource: experience.pin,
    wiki: {
      pages: Object.fromEntries(
        wikiPages.map(({ title, revision }) => [title, revision] as const).sort(([a], [b]) => compareText(a, b)),
      ),
      mobs: mobHealth.pin,
    },
  })
  const metaProblem = misfit(MetaSchema, meta, 'Meta')
  if (metaProblem !== undefined) {
    throw new Error(metaProblem)
  }

  return {
    ...data,
    meta,
    resolvedIcons,
    iconManifest,
    warnings: parsed.flatMap(({ file, warnings }) => warnings.map((reason) => ({ file, reason }))),
  }
}
