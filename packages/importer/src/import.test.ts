import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { fromRoman } from '@r0cksolid/emerald-core'
import { KUUDRA_TIERS } from '@r0cksolid/emerald-core/loot'
import { IconsDataSchema } from '@r0cksolid/emerald-icons'
import { importDirectory } from './import.ts'
import type { ImportSources, MinecraftSource } from './import.ts'
import { isJsonObject, parseJsonText } from './json.ts'
import type { JsonObject } from './json.ts'
import { readPetNums } from './pets.ts'
import type { PetNums } from './pets.ts'
import { resourceArchive } from './minecraft/resources.ts'
import { readUnifont } from './minecraft/unifont.ts'
import { DATA_SOURCES } from './data-sources.ts'
import { DATA_NAMES, ICONS_FILE, dataFile, dataTexts, iconsText } from './data-files.ts'
import type { ImportData } from './data-files.ts'
import { checkData } from './check-data.ts'
import { writeImport } from './write-import.ts'
import { acquireHypixel } from './minecraft/sources.ts'
import { sha1Of } from './minecraft/download.ts'

const fixture = fileURLToPath(new URL('../testing/neu/', import.meta.url))
const importedAt = '2026-01-03T00:00:00.000Z'

/**
 * A pack font with a sheet of one private-use symbol and a tick, and a sheet of three stat
 * symbols: Strength, Intelligence and Farming Fortune. Minecraft's own sheets draw the tick
 * too, a heart, the digits on an ascii sheet, and a yin-yang on a taller accented sheet.
 */
const font = {
  'assets/minecraft/font/default.json': strToU8(
    JSON.stringify({
      providers: [
        {
          type: 'bitmap',
          file: 'hypixel_skyblock:gui/mobs.png',
          ascent: 7,
          height: 7,
          chars: ['\uE084\u2714'],
        },
        {
          type: 'bitmap',
          file: 'hypixel_skyblock:gui/stats.png',
          ascent: 7,
          height: 7,
          chars: ['\uE00D\uE003\uE051'],
        },
      ],
    }),
  ),
  'assets/hypixel_skyblock/textures/gui/mobs.png': new Uint8Array([1]),
  'assets/hypixel_skyblock/textures/gui/stats.png': new Uint8Array([1]),
  'assets/minecraft/font/include/default.json': strToU8(
    JSON.stringify({
      providers: [
        {
          type: 'bitmap',
          file: 'minecraft:font/nonlatin_european.png',
          ascent: 7,
          chars: ['\u2714\u2764'],
        },
        {
          type: 'bitmap',
          file: 'minecraft:font/ascii.png',
          ascent: 7,
          chars: ['0123456789'],
        },
        {
          type: 'bitmap',
          file: 'minecraft:font/accented.png',
          height: 12,
          ascent: 10,
          chars: ['\u2764\u262F'],
        },
      ],
    }),
  ),
  'assets/minecraft/textures/font/nonlatin_european.png': new Uint8Array([1]),
  'assets/minecraft/textures/font/ascii.png': new Uint8Array([1]),
  'assets/minecraft/textures/font/accented.png': new Uint8Array([1]),
}

/**
 * A Unifont that draws every symbol the fixture font does, a shamrock, a bone beyond the
 * Basic Multilingual Plane, a star no item uses, a letter and a closing quote.
 */
const unifont = readUnifont(
  zipSync({
    'unifont.hex': strToU8(
      ['2714', '2764', '262F', '2618', '1F9B4', '2605', '0061', '2019']
        .map((code, index) => `${code}:${String(index).repeat(32)}`)
        .join('\n'),
    ),
  }),
)

/** A jar that pictures diamonds and nothing else. */
const jar = zipSync({
  'assets/minecraft/atlases/items.json': strToU8('{"sources":[{"type":"directory","source":"item","prefix":"item/"}]}'),
  'assets/minecraft/models/item/generated.json': strToU8('{"parent":"builtin/generated"}'),
  'assets/minecraft/items/diamond.json': strToU8('{"model":{"type":"model","model":"item/diamond"}}'),
  'assets/minecraft/models/item/diamond.json': strToU8(
    '{"parent":"item/generated","textures":{"layer0":"item/diamond"}}',
  ),
  'assets/minecraft/textures/item/diamond.png': new Uint8Array([1]),
  ...font,
})

/** A pinned release, and the resources of {@link jar} alone. */
const minecraft: MinecraftSource = {
  release: {
    version: '26.3',
    jarUrl: `https://piston-data.mojang.com/v1/objects/${'f'.repeat(40)}/client.jar`,
    jarSha1: 'f'.repeat(40),
  },
  official: {
    pin: {
      deployId: 'b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b',
      packFormat: 97,
      url: 'https://resourcepacks.hypixel.net/SkyBlock/b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b/97.zip',
      sha1: 'c'.repeat(40),
    },
    resources: resourceArchive([jar]),
  },
  unifont: {
    pin: {
      assetIndexId: '34',
      assetIndexSha1: 'd'.repeat(40),
      sha1: 'e'.repeat(40),
    },
    bitmaps: unifont,
  },
}

/**
 * Hypixel's collections resource, as served: two fixture items, an aggregate, and an
 * item the fixture has no file for.
 */
const collectionsBody = new TextEncoder().encode(
  JSON.stringify({
    success: true,
    lastUpdated: 1,
    version: '0.27.2.17',
    collections: {
      MINING: {
        name: 'Mining',
        items: { DIAMOND: {}, GEMSTONE_COLLECTION: {}, NEW_ORE: {} },
      },
      FORAGING: { name: 'Foraging', items: { 'LOG:1': {} } },
    },
  }),
)
/**
 * Hypixel's items resource, as served: a fixture item earning XP in two actions, one
 * written with a damage value, one the fixture has no file for, and one earning none.
 */
const itemsBody = new TextEncoder().encode(
  JSON.stringify({
    success: true,
    lastUpdated: 1_796_233_080_325,
    items: [
      { id: 'LOG:1', experience: { foraging: { BREAK_BLOCK: 6 } } },
      {
        id: 'DIAMOND',
        experience: { mining: { MINION_STORAGE: 0.4, BREAK_BLOCK: 3 } },
      },
      { id: 'NEW_ORE', experience: { mining: { BREAK_BLOCK: 5 } } },
      { id: 'EMERALD' },
    ],
  }),
)
/** A floor's loot page on the wiki, whose Wood chest holds one item. */
const lootPage = (title: string, item: string) => `
{{Catacombs Chest Loot Table Entry
|floor = ${fromRoman(/Floor (\w+)/.exec(title)?.[1] ?? '')}${title.includes('Master Mode') ? '\n|master_mode = yes' : ''}
|chest = Wood
|entry = ${item}
|added_cost = 0
|total_cost = 0
|quality = 0
|weight = 1
|first_roll_chance = {{Green|100%}} (guaranteed)
|average_chance_no_bonuses = {{Green|100%}} (guaranteed)
|average_chance_max_bonuses = {{Green|100%}} (guaranteed)
}}`
/** Kuudra's loot page on the wiki, whose free chests hold one item. */
const kuudraPage = (item: string) =>
  KUUDRA_TIERS.map(
    (tier) => `
|-|${tier}=
{| class="wikitable"
|+ Free Chest
! Item
|-
| {{Item|${item}|amount=1}}
| 1
| {{Green|100%}}
|}`,
  ).join('\n')
/**
 * A wiki with a potion module that holds no potion, each floor's loot page, whose Wood chest
 * and Kuudra's free chests hold `loot`, each floor's own page, which states no base XP, and each
 * enchantment's page, whose books combine up to level III.
 */
const wikiWith =
  (loot: string): ImportSources['wiki'] =>
  async (requests) => {
    const textOf = (title: string) => {
      if (title === 'Module:Potion/Data') {
        return 'return {}'
      }
      if (title === 'Awkward Potion') {
        return `It is made by adding [[${loot}]] to [[Water Bottle]]s.`
      }
      if (title === 'Kuudra/Loot') {
        return kuudraPage(loot)
      }
      if (/^The Catacombs - Floor \w+$/.test(title)) {
        return '{{Infobox/Dungeon floor\n}}'
      }
      return title.startsWith('The Catacombs - ')
        ? lootPage(title, loot)
        : `{{Infobox/Enchantment}}\n{{Item|Enchanted Book|enchant=${title}}} can be combined on an {{Item|Anvil}} up to {{Ench|${title} III}}.`
    }
    return requests.map(([first = '', title = first]) => ({
      title,
      revision: 7,
      text: textOf(title),
    }))
  }
/** The fixtures every import reads, unless a test overrides one. */
const sources: ImportSources = {
  neu: {
    directory: fixture,
    revision: 'f1x7ure0000000000000000000000000000000002',
    commitDate: '2026-01-02T03:04:05+00:00',
  },
  /** The SkyShards fixture, whose shards match the NEU fixture's shard constants and items. */
  skyshards: {
    directory: fileURLToPath(new URL('../testing/skyshards/', import.meta.url)),
    revision: '5ky5hard50000000000000000000000000000001',
    commitDate: '2026-01-01T02:03:04+00:00',
  },
  /** The SkyShards-Greenhouse fixture, whose plants match the NEU fixture's items. */
  'skyshards-greenhouse': {
    directory: fileURLToPath(new URL('../testing/skyshards-greenhouse/', import.meta.url)),
    revision: '9reen0000000000000000000000000000000000001',
    commitDate: '2026-01-01T03:04:05+00:00',
  },
  minecraft,
  collections: { kind: 'served', body: collectionsBody },
  skillActions: { kind: 'served', body: itemsBody },
  wiki: wikiWith('Diamond'),
  mobHealth: {
    kind: 'served',
    tables: {
      pin: {
        newestRevision: 9,
        fetchedAt: '2026-01-02T00:00:00.000Z',
        variantsSha1: 'c'.repeat(40),
        statsSha1: 'd'.repeat(40),
      },
      variants: [],
      stats: [],
    },
  },
}

/**
 * Writes a checkout that serves as both a SkyShards checkout that lists no shards and a
 * SkyShards-Greenhouse checkout that lists no plants.
 *
 * @param directory - Where to write it.
 * @returns The directory.
 */
async function writeNoShards(directory: string) {
  await mkdir(join(directory, 'src'), { recursive: true })
  await mkdir(join(directory, 'public'))
  await writeFile(join(directory, 'src', 'desc.json'), '{}')
  await writeFile(join(directory, 'public', 'fusion-properties.json'), '{}')
  await writeFile(join(directory, 'public', 'fusion-data.json'), '{"shards":{}}')
  await mkdir(join(directory, 'public', 'greenhouse'))
  await writeFile(join(directory, 'public', 'greenhouse', 'data.json'), '{"crops":{},"mutations":{}}')
  return directory
}

/**
 * Copies the fixture, adds the given item files, and imports the copy.
 *
 * @param files - Item files by name, written over the fixture's.
 * @param petnums - Content for `constants/petnums.json` in place of the fixture's.
 * @param resources - Models and textures in place of those in {@link jar}.
 * @returns The import of the copy.
 */
async function importWith(files: Record<string, string>, petnums?: unknown, resources = minecraft.official.resources) {
  const directory = await mkdtemp(join(tmpdir(), 'emerald-neu-'))
  try {
    await cp(fixture, directory, { recursive: true })
    for (const [name, content] of Object.entries(files)) {
      await writeFile(join(directory, 'items', name), content)
    }
    if (petnums !== undefined) {
      await writeFile(join(directory, 'constants', 'petnums.json'), JSON.stringify(petnums))
    }
    return await importDirectory(
      {
        ...sources,
        neu: { ...sources.neu, directory },
        minecraft: { ...minecraft, official: { ...minecraft.official, resources } },
      },
      importedAt,
    )
  } finally {
    await rm(directory, { recursive: true })
  }
}

/** The fixture's Diamond, which other records name, so an import without it fails. */
async function diamondFile(): Promise<JsonObject> {
  const diamond = parseJsonText(await readFile(join(fixture, 'items', 'DIAMOND.json'), 'utf8'))
  if (!isJsonObject(diamond)) {
    throw new Error('The fixture has no Diamond.')
  }
  return diamond
}

/** NBT holding `petInfo` as NEU writes it: JSON inside a quoted SNBT string. */
const petTag = (type: string, tier: string) =>
  `{ExtraAttributes:{petInfo:"${JSON.stringify({ type, tier }).replaceAll('"', String.raw`\"`)}"}}`

/** A notice for every data source, for the tests that write an import. */
const notices = {
  neu: Buffer.from('Synthetic NEU notice.'),
  skyshards: Buffer.from('Synthetic SkyShards notice.'),
  'skyshards-greenhouse': Buffer.from('Synthetic SkyShards-Greenhouse notice.'),
  minecraft: 'Synthetic jar notice.',
  hypixel: 'Synthetic pack notice.',
  unifont: 'Synthetic Unifont notice.',
  wiki: 'Synthetic wiki notice.',
}

/** Creates a directory for each package's data under a temporary one, every file in them an earlier import's. */
async function earlierImport(temporary: string) {
  const directories = { core: join(temporary, 'core'), icons: join(temporary, 'icons') }
  const files = [
    ...DATA_NAMES.map((name) => join(directories.core, dataFile(name))),
    join(directories.icons, ICONS_FILE),
    join(directories.icons, 'icon-manifest.json'),
  ]
  await mkdir(directories.core)
  await mkdir(directories.icons)
  for (const file of files) {
    await writeFile(file, 'old generation')
  }
  const expectUnchanged = async () => {
    for (const file of files) {
      expect(await readFile(file, 'utf8')).toBe('old generation')
    }
  }
  return { directories, expectUnchanged }
}

describe('importDirectory', () => {
  it('publishes a validated manifest last and preserves prior outputs when validation or source acquisition fails', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-manifest-publication-'))
    const imported = await importWith({})
    const iconManifest = imported.iconManifest
    const result = imported
    try {
      const { directories, expectUnchanged } = await earlierImport(directory)
      const invalid = [
        { ...iconManifest, items: [] },
        {
          ...iconManifest,
          items: [...iconManifest.items, ...iconManifest.items],
        },
        { ...iconManifest, coverage: { ...iconManifest.coverage, none: 999 } },
      ]
      for (const manifest of invalid) {
        await expect(writeImport(directories, { ...result, iconManifest: manifest }, notices)).rejects.toThrow(
          /manifest|mapping/,
        )
        await expectUnchanged()
      }
      await expect(
        acquireHypixel(
          imported.meta.hypixel,
          async () => {
            throw new Error('Temporary source outage: 503.')
          },
          join(directory, 'source-cache'),
        ),
      ).rejects.toThrow(/Temporary source outage/)
      await expectUnchanged()
      for (const icon of [
        {
          kind: 'generated' as const,
          assetId: '0'.repeat(64),
          variant: 'native' as const,
        },
        {
          kind: 'generated' as const,
          assetId: result.iconManifest.recipes[0]?.id ?? '',
          variant: 'sized' as const,
        },
      ]) {
        const [firstGenerated = ''] =
          Object.entries(result.icons.icons).find(([, { kind }]) => kind === 'generated') ?? []
        const icons = { ...result.icons, icons: { ...result.icons.icons, [firstGenerated]: icon } }
        await expect(writeImport(directories, { ...result, icons }, notices)).rejects.toThrow(/mapping disagree/)
        await expectUnchanged()
      }
      // A manifest pinning another NEU revision than the meta is caught before anything
      // is written; the texture export relies on this check and no longer repeats it.
      const meta = { ...result.meta, neuRevision: 'c'.repeat(40) }
      await expect(writeImport(directories, { ...result, meta }, notices)).rejects.toThrow(/pin different sources/)
      await expectUnchanged()
      // A blank SkyShards notice is caught before anything is written.
      await expect(
        writeImport(directories, result, {
          ...notices,
          skyshards: Buffer.from('  '),
        }),
      ).rejects.toThrow('Missing SkyShards notice.')
      await expectUnchanged()
      await writeImport(directories, result, notices)
      expect(JSON.parse(await readFile(join(directories.icons, 'icon-manifest.json'), 'utf8'))).toEqual(iconManifest)
      expect(await readFile(join(directories.icons, ICONS_FILE), 'utf8')).toBe(iconsText(result.icons))
      for (const [file, text] of Object.entries(dataTexts(result))) {
        expect(await readFile(join(directories.core, file), 'utf8')).toBe(text)
      }
      for (const { id, noticeFile, packages } of DATA_SOURCES) {
        for (const to of packages) {
          expect(await readFile(join(directories[to], noticeFile))).toEqual(Buffer.from(notices[id]))
        }
      }
      // Each package holds its own sources' notices alone, and nothing staged stays behind.
      expect((await readdir(directories.icons)).sort()).toEqual([
        'LICENSE',
        'LICENSE.hypixel',
        'LICENSE.minecraft',
        'LICENSE.unifont',
        'icon-manifest.json',
        'icons.json',
      ])
      expect(
        (await readdir(directories.core)).filter((name) => name.startsWith('.') || name.startsWith('LICENSE')),
      ).toEqual(['LICENSE', 'LICENSE.skyshards', 'LICENSE.skyshards-greenhouse', 'LICENSE.wiki'])
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('refuses to write records that break a rule, wrong counts, or a schema misfit, naming the fault', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-import-gate-'))
    const result = await importWith({})
    const { items, lore, meta, greenhouse, levels, npcs, pets } = result
    const faults: Array<Partial<ImportData> & { error: string | RegExp }> = [
      {
        lore: { ...lore, stats: { ...lore.stats, Warmth: { glyph: '☃' } } },
        error: 'The stat Warmth has glyph U+2603, which the glyph table lacks.',
      },
      {
        greenhouse: {
          ...greenhouse,
          mutations: [
            ...greenhouse.mutations,
            {
              id: 'GHOSTBLOOM',
              size: 1,
              surface: 'farmland',
              requirements: [{ plant: { kind: 'item', id: 'NOWHERE' }, count: 1 }],
            },
          ],
        },
        error: 'The mutation GHOSTBLOOM requires NOWHERE, which has no plant or mutation record.',
      },
      {
        levels: { ...levels, catacombs: { ...levels.catacombs, levels: [50, 40] } },
        error: "The Catacombs curve's level totals must rise from at least 1, not: 50, 40.",
      },
      {
        levels: { ...levels, catacombs: { ...levels.catacombs, levels: [50, 2 ** 53] } },
        error: /^Levels data does not fit the model:\n✖ .*\n {2}→ at catacombs\.levels\[1\]$/,
      },
      {
        npcs: { ...npcs, places: [...npcs.places, ...npcs.places] },
        error: 'The NPC ADVENTURER_NPC has more than one record.',
      },
      {
        pets: { ...pets, pets: [...pets.pets, ...pets.pets] },
        error: 'The pet ARMADILLO;2 has more than one record.',
      },
      {
        mobs: { ...result.mobs, variants: [] },
        error: /^A drop of \S+ names the mob variant \S+, which has no record\.$/,
      },
      {
        meta: {
          ...meta,
          counts: { ...meta.counts, items: meta.counts.items + 1 },
        },
        error: /The meta's counts .* disagree with the records'/,
      },
      {
        items: { ...items, items: [...items.items, ...items.items.slice(0, 1)] },
        error: /^The item \S+ has more than one record\.$/,
      },
      {
        lore: { ...lore, lore: lore.lore.slice(1) },
        error: /^The lore does not have one record per item, in the items' order, from \S+ on\.$/,
      },
      {
        lore: {
          ...lore,
          lore: lore.lore.map((record, index) => (index === 0 ? { ...record, wikiLinks: ['ftp://wiki'] } : record)),
        },
        error: /^Lore data does not fit the model:\n✖ .*\n {2}→ at lore\[0\]\.wikiLinks\[0\]$/,
      },
      {
        lore: { ...lore, stats: { ...lore.stats, '❤ Health': {} } },
        error: 'The stat ❤ Health keeps its lore symbol in its name.',
      },
      {
        lore: {
          ...lore,
          lore: lore.lore.map((record, index) => (index === 0 ? { ...record, lines: ['Warmth: +5'] } : record)),
        },
        error: 'The lore reads a stat Warmth, which the stat table lacks.',
      },
    ]
    try {
      const { directories, expectUnchanged } = await earlierImport(directory)
      for (const { error, ...records } of faults) {
        await expect(writeImport(directories, { ...result, ...records }, notices)).rejects.toThrow(error)
        await expectUnchanged()
      }
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
  it('publishes a finished display descriptor for a sprite', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-source-import-'))
    const pin = {
      deployId: 'b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b',
      packFormat: 97,
      url: 'https://resourcepacks.hypixel.net/SkyBlock/b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b/97.zip',
      sha1: 'a'.repeat(40),
    }
    try {
      await mkdir(join(directory, 'items'))
      // A checkout without pets has no pet values.
      await mkdir(join(directory, 'constants'))
      await writeFile(join(directory, 'constants', 'petnums.json'), '{}')
      // Nor shards: NEU's shard constants and a SkyShards checkout list none.
      await writeFile(join(directory, 'constants', 'attribute_shards.json'), '{"attributes":[]}')
      // Nor islands.
      await writeFile(join(directory, 'constants', 'islands.json'), '{"area_names":{}}')
      // Every checkout has every slayer and the Catacombs curve, so the fixture's stand in.
      for (const file of ['leveling.json', 'misc.json']) {
        await cp(join(fixture, 'constants', file), join(directory, 'constants', file))
      }
      // Nor mined blocks.
      await mkdir(join(directory, 'mining', 'blocks'), { recursive: true })
      const noShards = await writeNoShards(join(directory, 'skyshards'))
      await writeFile(
        join(directory, 'items', 'PHONE.json'),
        JSON.stringify({
          internalname: 'PHONE',
          displayname: 'Phone',
          lore: ['COMMON'],
          itemid: 'minecraft:paper',
          nbttag: '{ItemModel:"hypixel_skyblock:item/phone"}',
        }),
      )
      // Every checkout has the potions brewing starts from.
      for (const file of ['POTION.json', 'POTION_AWKWARD.json']) {
        await cp(join(fixture, 'items', file), join(directory, 'items', file))
      }
      const resources = resourceArchive([
        zipSync({
          'assets/minecraft/atlases/items.json': strToU8(
            '{"sources":[{"type":"directory","source":"item","prefix":"item/"}]}',
          ),
          'assets/minecraft/models/item/generated.json': strToU8('{"parent":"builtin/generated"}'),
          'assets/hypixel_skyblock/items/item/phone.json': strToU8(
            '{"model":{"type":"model","model":"hypixel_skyblock:item/phone"}}',
          ),
          'assets/hypixel_skyblock/models/item/phone.json': strToU8(
            JSON.stringify({
              parent: 'item/generated',
              textures: { layer0: 'hypixel_skyblock:item/phone' },
            }),
          ),
          'assets/hypixel_skyblock/textures/item/phone.png': new Uint8Array([1]),
          ...font,
        }),
      ])
      const shardless: ImportSources = {
        ...sources,
        neu: { ...sources.neu, directory },
        skyshards: { ...sources.skyshards, directory: noShards },
        'skyshards-greenhouse': {
          ...sources['skyshards-greenhouse'],
          directory: noShards,
        },
        wiki: wikiWith('Phone'),
      }
      const result = await importDirectory(
        {
          ...shardless,
          minecraft: { ...minecraft, official: { pin, resources } },
        },
        importedAt,
      )
      expect(result.meta.hypixel).toEqual(pin)
      expect(result.iconManifest?.items[0]).toMatchObject({
        id: 'PHONE',
        icon: { kind: 'generated', renderKind: 'sprite' },
      })
      expect(result.resolvedIcons.get('PHONE')).toMatchObject({
        icon: {
          kind: 'generated',
          recipe: {
            parts: [{ layers: [{ texture: 'hypixel_skyblock:item/phone' }] }],
          },
        },
      })
      expect(result.icons.icons['PHONE']).toEqual({
        kind: 'generated',
        assetId: result.iconManifest?.recipes[0]?.id,
        variant: 'native',
      })
      const ordinary = await importDirectory(shardless, importedAt)
      expect(result.icons).not.toEqual(ordinary.icons)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
  it('stops at a custom model with an inherited unknown field, though the vanilla icon is usable', async () => {
    const pack = zipSync({
      'assets/minecraft/items/custom.json': strToU8('{"model":{"type":"model","model":"item/custom"}}'),
      'assets/minecraft/models/item/custom.json': strToU8('{"parent":"item/base"}'),
      'assets/minecraft/models/item/base.json': strToU8(
        JSON.stringify({
          textures: { side: 'item/diamond' },
          elements: [{ from: [0, 0, 0], to: [16, 16, 16], faces: { north: { texture: '#side' } }, glow: true }],
        }),
      ),
    })
    const diamond = { ...(await diamondFile()), nbttag: '{ItemModel:"custom"}' }
    await expect(
      importWith({ 'DIAMOND.json': JSON.stringify(diamond) }, undefined, resourceArchive([jar, pack])),
    ).rejects.toThrow(
      "DIAMOND: the model minecraft:item/custom, or one it inherits from, has a field the renderer doesn't know: elements[0].glow.",
    )
  })
  it('stores each item file as an item with a lore-derived rarity, its lore as plain text, and the NEU revision in the meta', async () => {
    const { items, lore, meta, icons } = await importDirectory(sources, importedAt)
    const item = (id: string) => items.items.find((entry) => entry.id === id)
    const loreOf = (id: string) => lore.lore.find((entry) => entry.id === id)

    expect(item('ENCHANTED_DIAMOND')).toEqual({
      id: 'ENCHANTED_DIAMOND',
      displayName: 'Enchanted Diamond',
      rarity: 'UNCOMMON',
      category: 'item',
    })
    expect(loreOf('ENCHANTED_DIAMOND')).toEqual({
      id: 'ENCHANTED_DIAMOND',
      lines: ['Shiny.', '', 'UNCOMMON'],
      // The file also lists an empty link, one that is not a web address,
      // and one that starts like a web address but does not parse.
      wikiLinks: ['https://wiki.hypixel.net/Enchanted_Diamond'],
    })
    expect(icons.icons['ENCHANTED_DIAMOND']).toEqual({
      kind: 'generated',
      assetId: expect.stringMatching(/^[0-9a-f]{64}$/),
      variant: 'native',
    })
    // A link ends up in a browser, so only web addresses are kept.
    expect(meta.skipped).toContainEqual({
      kind: 'link',
      file: 'items/ENCHANTED_DIAMOND.json',
      reason: 'Wiki link is not a web address: javascript:alert(1)',
    })
    expect(meta.skipped).toContainEqual({
      kind: 'link',
      file: 'items/ENCHANTED_DIAMOND.json',
      reason: 'Wiki link is not a web address: http://[',
    })
    expect(item('DIAMOND')).toMatchObject({ rarity: 'COMMON' })
    // No rarity line in the lore: the colour of the name decides.
    expect(item('ADVENTURER_NPC')).toMatchObject({ rarity: 'RARE' })
    // A pet's level placeholder is not part of its name; its lore says it is a pet.
    expect(item('SHEEP;1')).toMatchObject({
      displayName: 'Sheep',
      rarity: 'UNCOMMON',
      category: 'pet',
    })
    expect(loreOf('SHEEP;1')).toHaveProperty('pet', true)
    expect(loreOf('DIAMOND')).not.toHaveProperty('pet')
    expect(item('LOG-1')).toMatchObject({ displayName: 'Spruce Wood' })
    // The jar pictures diamonds only, so a 1.8 log has no picture.
    expect(icons.icons['LOG-1']).toEqual({ kind: 'none' })
    expect(meta.minecraft).toEqual(minecraft.release)
    expect(meta).toMatchObject({
      neuRevision: sources.neu.revision,
      neuCommitDate: sources.neu.commitDate,
    })
    // Three fixture items are diamonds; only the nine shards' skulls carry a skin.
    expect(meta.counts.icons).toEqual({ generated: 3, head: 9, none: 22 })
  })

  it('stores a shard record per shard, and the SkyShards revision in the meta', async () => {
    const { shards, meta } = await importDirectory(sources, importedAt)

    expect(shards.shards.map(({ code }) => code)).toEqual(['C1', 'C4', 'C7', 'C13', 'U40', 'R49', 'L30', 'L33', 'L49'])
    expect(meta).toMatchObject({
      skyshardsRevision: sources.skyshards.revision,
      skyshardsCommitDate: sources.skyshards.commitDate,
      counts: { shards: 9 },
    })
  })

  it('stores the Greenhouse records, and the SkyShards-Greenhouse revision in the meta', async () => {
    const { greenhouse, meta } = await importDirectory(sources, importedAt)

    expect(greenhouse.mutations.map(({ id }) => id)).toEqual([
      'ASHWREATH',
      'WITHERBLOOM',
      'LONELILY',
      'CINDERSHADE',
      'GODSEED',
    ])
    expect(greenhouse.plants).toHaveLength(3)
    expect(meta).toMatchObject({
      greenhouseRevision: sources['skyshards-greenhouse'].revision,
      greenhouseCommitDate: sources['skyshards-greenhouse'].commitDate,
      counts: { mutations: 5 },
    })
  })

  it('stores a slayer record per slayer', async () => {
    const { levels } = await importDirectory(sources, importedAt)

    expect(levels.slayers.map(({ id }) => id)).toEqual(['zombie', 'spider', 'wolf', 'enderman', 'blaze', 'vampire'])
  })

  it("stores Hypixel's collection items, and the resource's version and SHA-1 in the meta", async () => {
    const { items, meta } = await importDirectory(sources, importedAt)

    expect(items.collections).toEqual([
      { item: 'DIAMOND', skill: 'MINING' },
      { item: 'LOG-1', skill: 'FORAGING' },
    ])
    expect(meta).toMatchObject({
      collections: { version: '0.27.2.17', sha1: sha1Of(collectionsBody) },
      counts: { collections: 2 },
    })
    expect(meta.skipped).toContainEqual({
      kind: 'collection',
      file: 'collections',
      reason: 'Mining collection item NEW_ORE has no item file.',
    })
  })

  it("stores each of NEU's mining blocks with its drop and breaking power, and skips one whose drop has no item file", async () => {
    const { items, meta } = await importDirectory(sources, importedAt)

    expect(items.minedBlocks).toEqual([{ name: 'Pure Diamond', drop: 'DIAMOND', breakingPower: 3 }])
    expect(meta.counts.minedBlocks).toBe(1)
    expect(meta.skipped).toContainEqual({
      kind: 'block',
      file: 'mining/blocks/titanium.json',
      reason: 'Mined block Titanium Ore drops TITANIUM_ORE, which has no item file.',
    })
  })

  it("stores each skill action of Hypixel's items resource, and the resource's lastUpdated and SHA-1 in the meta", async () => {
    const { levels, meta } = await importDirectory(sources, importedAt)

    expect(levels.skillActions).toEqual([
      { item: 'DIAMOND', skill: 'MINING', action: 'BREAK_BLOCK', xp: 3 },
      { item: 'DIAMOND', skill: 'MINING', action: 'MINION_STORAGE', xp: 0.4 },
      { item: 'LOG-1', skill: 'FORAGING', action: 'BREAK_BLOCK', xp: 6 },
    ])
    expect(meta).toMatchObject({
      itemsResource: {
        lastUpdated: 1_796_233_080_325,
        sha1: sha1Of(itemsBody),
      },
      counts: { skillActions: 3 },
    })
    expect(meta.skipped).toContainEqual({
      kind: 'skillAction',
      file: 'items',
      reason: 'Skill XP item NEW_ORE has no item file.',
    })
    // An action the model does not know fails the import, as an unknown skill does.
    const unknown = new TextEncoder().encode(
      JSON.stringify({
        success: true,
        lastUpdated: 1,
        items: [{ id: 'DIAMOND', experience: { mining: { SMELT_ITEM: 1 } } }],
      }),
    )
    await expect(
      importDirectory({ ...sources, skillActions: { kind: 'served', body: unknown } }, importedAt),
    ).rejects.toThrow(/action SMELT_ITEM for DIAMOND/)
  })

  it('keeps every crafting recipe of a file, numbered in source order', async () => {
    const { recipes, meta } = await importDirectory(sources, importedAt)
    const crafts = (id: string) => recipes.recipes.filter((recipe) => recipe.output === id && recipe.kind === 'craft')

    expect(crafts('REFINED_DIAMOND')).toEqual([
      {
        kind: 'craft',
        id: 'REFINED_DIAMOND:craft:0',
        output: 'REFINED_DIAMOND',
        outputCount: 1,
        unlockText: 'Requires: HotM 2',
        completeness: { status: 'complete' },
        costs: [
          { kind: 'item', id: 'ENCHANTED_DIAMOND', count: 2, slot: 'A1' },
          // `LOG-1` is an item id; only the last colon separates the count.
          { kind: 'item', id: 'LOG-1', count: 4, slot: 'A2' },
        ],
      },
      {
        kind: 'craft',
        id: 'REFINED_DIAMOND:craft:1',
        output: 'REFINED_DIAMOND',
        outputCount: 2,
        unlockText: 'Requires: HotM 2',
        // Neither the half block in B1 nor the coins in B3 can be represented, so the
        // recipe goes on without them and says so.
        completeness: {
          status: 'incomplete',
          issues: [
            { kind: 'invalid-cost', text: 'DIAMOND_BLOCK:0.5', slot: 'B1' },
            { kind: 'invalid-cost', text: 'SKYBLOCK_COIN:5', slot: 'B3' },
          ],
        },
        costs: [{ kind: 'item', id: 'ENCHANTED_DIAMOND', count: 16, slot: 'B2' }],
      },
    ])
    expect(meta.skipped).toContainEqual({
      kind: 'ingredient',
      file: 'items/REFINED_DIAMOND.json',
      reason: 'Ingredient is not an item id with a positive whole count: DIAMOND_BLOCK:0.5',
    })
    // The same recipe has coins in B3; a crafting grid holds items only.
    expect(meta.skipped).toContainEqual({
      kind: 'ingredient',
      file: 'items/REFINED_DIAMOND.json',
      reason: 'Coins are not a valid ingredient here: SKYBLOCK_COIN:5',
    })
    // The legacy top-level `recipe`, which is also a vanilla decomposition.
    expect(crafts('DIAMOND')).toEqual([
      {
        kind: 'craft',
        id: 'DIAMOND:craft:0',
        output: 'DIAMOND',
        outputCount: 9,
        completeness: { status: 'complete' },
        costs: [{ kind: 'item', id: 'DIAMOND_BLOCK', count: 1, slot: 'A1' }],
      },
    ])
  })

  it('parses a forge recipe with its HotM tier and a Kat upgrade with its coins', async () => {
    const { recipes, pets } = await importDirectory(sources, importedAt)

    expect(recipes.recipes.find(({ id }) => id === 'REFINED_DIAMOND:forge:0')).toEqual({
      kind: 'forge',
      id: 'REFINED_DIAMOND:forge:0',
      output: 'REFINED_DIAMOND',
      outputCount: 1,
      unlockText: 'Requires: HotM 2',
      hotmTier: 2,
      durationSeconds: 28_800,
      completeness: { status: 'complete' },
      costs: [
        { kind: 'item', id: 'ENCHANTED_DIAMOND', count: 2 },
        { kind: 'coins', amount: 5000 },
      ],
    })
    expect(pets.upgrades).toEqual([
      {
        kind: 'kat',
        id: 'SHEEP;1:kat:0',
        output: 'SHEEP;1',
        outputCount: 1,
        durationSeconds: 3600,
        completeness: { status: 'complete' },
        costs: [
          { kind: 'item', id: 'SHEEP;0', count: 1 },
          { kind: 'item', id: 'ENCHANTED_DIAMOND', count: 8 },
          { kind: 'coins', amount: 25_000 },
        ],
      },
    ])
  })

  it('numbers the NPC offers for one output by seller and then cost', async () => {
    const { npcs, meta } = await importDirectory(sources, importedAt)

    expect(npcs.offers.filter((offer) => offer.output === 'DIAMOND_BLOCK')).toEqual([
      {
        kind: 'npc',
        id: 'DIAMOND_BLOCK:npc:0',
        output: 'DIAMOND_BLOCK',
        outputCount: 1,
        seller: { id: 'ADVENTURER_NPC', displayName: 'Adventurer' },
        completeness: { status: 'complete' },
        costs: [{ kind: 'coins', amount: 900 }],
      },
      // The merchant's file lists this offer second; coins sort before items.
      {
        kind: 'npc',
        id: 'DIAMOND_BLOCK:npc:1',
        output: 'DIAMOND_BLOCK',
        outputCount: 2,
        seller: { id: 'MINE_MERCHANT_NPC', displayName: 'Mine Merchant' },
        completeness: { status: 'complete' },
        costs: [{ kind: 'coins', amount: 800 }],
      },
      {
        kind: 'npc',
        id: 'DIAMOND_BLOCK:npc:2',
        output: 'DIAMOND_BLOCK',
        outputCount: 1,
        seller: { id: 'MINE_MERCHANT_NPC', displayName: 'Mine Merchant' },
        completeness: { status: 'complete' },
        costs: [
          { kind: 'item', id: 'ENCHANTED_DIAMOND', count: 1 },
          { kind: 'coins', amount: 5 },
        ],
      },
    ])
    expect(meta.skipped).toContainEqual({
      kind: 'offer',
      file: 'items/ADVENTURER_NPC.json',
      reason: 'Offer is for an item that has no item file: GHOST_ITEM',
    })
    expect(meta.counts.recipes.npc).toBe(4)
  })

  it('stores each mob variant once with its requirements, and each of its drops with its count range and chance', async () => {
    const { mobs, meta } = await importDirectory(sources, importedAt)
    const mob = 'DIAMOND_GOBLIN_MONSTER__0'
    const certain = { kind: 'parsed', percent: 100 }

    expect(mobs.variants.filter((variant) => variant.id === mob)).toEqual([
      {
        id: mob,
        itemId: 'DIAMOND_GOBLIN_MONSTER',
        displayName: 'Diamond Goblin',
        level: 50,
        // The drops entry's `panorama`, and its name.
        island: 'Dwarven Mines',
        islandId: 'mining_3',
        requirements: ['Requirements:', '- Spawns in the Dwarven Mines'],
      },
    ])
    expect(mobs.drops.filter((source) => source.mob === mob)).toEqual([
      {
        item: 'DIAMOND',
        mob,
        minCount: 3,
        maxCount: 3,
        chance: certain,
        notes: [],
      },
      // `x2-4` is a count range of a certain drop.
      {
        item: 'ENCHANTED_DIAMOND',
        mob,
        minCount: 2,
        maxCount: 4,
        chance: certain,
        notes: [],
      },
      {
        item: 'REFINED_DIAMOND',
        mob,
        minCount: 1,
        maxCount: 1,
        chance: { kind: 'parsed', percent: 2.5 },
        qualifier: 'per Hit',
        notes: ['Only with a Gemstone Gauntlet.'],
      },
      // `§a20%`: formatting codes do not make a chance unparseable.
      {
        item: 'DIAMOND_BLOCK',
        mob,
        minCount: 1,
        maxCount: 1,
        chance: { kind: 'parsed', percent: 20 },
        notes: [],
      },
      {
        item: 'EMERALD',
        mob,
        minCount: 1,
        maxCount: 1,
        chance: { kind: 'raw', text: 'x1-2%' },
        notes: [],
      },
      // No chance at all in the file.
      {
        item: 'LOG-1',
        mob,
        minCount: 1,
        maxCount: 1,
        chance: { kind: 'unknown' },
        notes: [],
      },
      {
        item: 'SHEEP;0',
        mob,
        minCount: 1,
        maxCount: 1,
        chance: { kind: 'parsed', percent: 1 },
        notes: [],
      },
      // Listed under the drop above as one of its `alternatives`.
      {
        item: 'SHEEP;1',
        mob,
        minCount: 1,
        maxCount: 1,
        chance: { kind: 'parsed', percent: 0.5 },
        notes: [],
      },
    ])
    expect(meta.skipped).toContainEqual({
      kind: 'drop',
      file: 'items/DIAMOND_GOBLIN_MONSTER.json',
      reason: 'Drop is not an item id with a positive whole count: DIAMOND:none',
    })
  })

  it("stores each NPC's island by id and name, and its coordinates when NEU gives all three", async () => {
    const { npcs } = await importDirectory(sources, importedAt)

    expect(npcs.places).toEqual([
      // The file gives `x` alone.
      { id: 'ADVENTURER_NPC', island: 'Hub', islandId: 'hub' },
      {
        id: 'MINE_MERCHANT_NPC',
        island: 'Dwarven Mines',
        islandId: 'mining_3',
        coordinates: { x: -11, y: 200, z: -20 },
      },
    ])
  })

  it("reads a mayor's place, whatever the id, and not a mob's", async () => {
    const place = { island: 'hub', x: -8, y: 45, z: -115 }
    const { npcs } = await importWith({
      'SCORPIUS_SPECIAL_MAYOR_MONSTER.json': JSON.stringify({
        internalname: 'SCORPIUS_SPECIAL_MAYOR_MONSTER',
        displayname: '§9Scorpius (Disgraced Special Mayor)',
        ...place,
      }),
      'BLADESOUL_MINIBOSS.json': JSON.stringify({
        internalname: 'BLADESOUL_MINIBOSS',
        displayname: '§8§lBladesoul §r§7(§c§lMINIBOSS§r§7)',
        ...place,
      }),
    })
    const ids = npcs.places.map(({ id }) => id)

    expect(ids).not.toContain('BLADESOUL_MINIBOSS')
    expect(npcs.places).toContainEqual({
      id: 'SCORPIUS_SPECIAL_MAYOR_MONSTER',
      island: 'Hub',
      islandId: 'hub',
      coordinates: { x: -8, y: 45, z: -115 },
    })
  })

  it("rejects the import when islands.json does not name an NPC's island, naming both", async () => {
    await expect(
      importWith({
        'LOST_NPC.json': JSON.stringify({
          internalname: 'LOST_NPC',
          displayname: '§fLost (NPC)',
          island: 'nowhere',
        }),
      }),
    ).rejects.toThrow('The NPC LOST_NPC is on island nowhere, which has no name in constants/islands.json.')
  })

  it("rejects the import when islands.json does not name a mob's island, naming both", async () => {
    await expect(
      importWith({
        'LOST_MONSTER.json': JSON.stringify({
          internalname: 'LOST_MONSTER',
          recipes: [{ type: 'drops', panorama: 'nowhere', drops: [] }],
        }),
      }),
    ).rejects.toThrow(
      'The mob variant LOST_MONSTER__0 is on island nowhere, which has no name in constants/islands.json.',
    )
  })

  it('takes the counts of a drop of one from its count note, and removes the note', async () => {
    const drops = [
      { id: 'DIAMOND', chance: '16.22%', extra: ['§eDrop Count: §7x2-3'] },
      { id: 'EMERALD:1', chance: '16.67%', extra: ['x1'] },
      { id: 'LOG-1', chance: '100%', extra: ['§eWeight: 10,000', '§7x1-3'] },
      // A kill can drop none, so the lowest count is zero.
      { id: 'DIAMOND_BLOCK', chance: '100%', extra: ['§eDrop Count: §7x0-2'] },
    ]
    const { mobs } = await importWith({
      'REVENANT_MONSTER.json': JSON.stringify({
        internalname: 'REVENANT_MONSTER',
        recipes: [{ type: 'drops', name: 'Revenant', drops }],
      }),
    })

    expect(
      mobs.drops
        .filter((source) => source.mob === 'REVENANT_MONSTER__0')
        .map(({ item, minCount, maxCount, notes }) => ({
          item,
          minCount,
          maxCount,
          notes,
        })),
    ).toEqual([
      { item: 'DIAMOND', minCount: 2, maxCount: 3, notes: [] },
      { item: 'EMERALD', minCount: 1, maxCount: 1, notes: [] },
      { item: 'LOG-1', minCount: 1, maxCount: 3, notes: ['Weight: 10,000'] },
      { item: 'DIAMOND_BLOCK', minCount: 0, maxCount: 2, notes: [] },
    ])
  })

  it("keeps an id's count above one over a count note that disagrees, and warns", async () => {
    const drops = [
      { id: 'DIAMOND:32', chance: '100%', extra: ['§7x2-4'] },
      // A note that agrees is no conflict.
      { id: 'EMERALD:3', chance: '100%', extra: ['x3'] },
    ]
    const { mobs, warnings } = await importWith({
      'CAPTAIN_SC.json': JSON.stringify({
        internalname: 'CAPTAIN_SC',
        recipes: [{ type: 'drops', name: 'Captain', drops }],
      }),
    })

    expect(mobs.drops.find((source) => source.mob === 'CAPTAIN_SC__0')).toMatchObject({
      minCount: 32,
      maxCount: 32,
      notes: ['x2-4'],
    })
    expect(warnings).toEqual([
      {
        file: 'items/CAPTAIN_SC.json',
        reason: "Drop count note x2-4 disagrees with the id's count, which is kept: DIAMOND:32",
      },
    ])
  })

  it("joins a drop's dashed notes where NEU wraps them, and leaves other notes as they are", async () => {
    const { mobs } = await importWith({
      'ZOMBIE_MONSTER.json': JSON.stringify({
        internalname: 'ZOMBIE_MONSTER',
        recipes: [
          {
            type: 'drops',
            drops: [
              {
                id: 'DIAMOND',
                extra: [
                  '§7 - Charm §cZombie Soldier§7, §cZombie§7.',
                  '§cCommander§7, or §cZombie Lord§7.',
                  '§7- Place Traps in §9Murkwater Depths§7.',
                  '§7(Underwater).',
                  '§7 - Kill §cFly§7 while',
                  '§7using Salts.',
                ],
              },
              {
                id: 'EMERALD',
                extra: ['§7Found in: Chest', '§7Chest Price: 5 coins'],
              },
            ],
          },
        ],
      }),
    })

    expect(mobs.drops.filter(({ mob }) => mob === 'ZOMBIE_MONSTER__0').map(({ notes }) => notes)).toEqual([
      [
        'Charm Zombie Soldier, Zombie Commander, or Zombie Lord.',
        'Place Traps in Murkwater Depths. (Underwater).',
        'Kill Fly while using Salts.',
      ],
      ['Found in: Chest', 'Chest Price: 5 coins'],
    ])
  })

  it("reads a rarity line's keyword before any colour", async () => {
    const { items, lore } = await importWith({
      'CROWN.json': JSON.stringify({
        internalname: 'CROWN',
        displayname: '§4Crown',
        lore: ['§4§lULTIMATE COSMETIC'],
      }),
      'BIT.json': JSON.stringify({
        internalname: 'BIT',
        displayname: '§bBits',
        lore: ['§c§l§ka§r §c§lVERY SPECIAL §c§l§ka'],
      }),
      'ALPHA_MINIBOSS.json': JSON.stringify({
        internalname: 'ALPHA_MINIBOSS',
        displayname: '§4Sven Alpha §7(§c§lMINIBOSS§7)',
        lore: ['§7Spawns from slain §aWolves§7.'],
      }),
    })
    const item = (id: string) => items.items.find((item) => item.id === id)

    expect(item('CROWN')?.rarity).toBe('ULTIMATE')
    // Obfuscated decoration around the line is no part of it.
    expect(item('BIT')?.rarity).toBe('VERY_SPECIAL')
    expect(lore.lore.find(({ id }) => id === 'BIT')?.lines).toEqual(['VERY SPECIAL'])
    // A dark red name is a mob's, which has no rarity.
    expect(item('ALPHA_MINIBOSS')?.rarity).toBe('UNKNOWN')
  })

  it('removes obfuscated decoration around item, mob and seller names, and keeps obfuscated text anywhere else', async () => {
    const outlaw = '§5§k§lM§5§lMage Outlaw§k§lM'
    const { items, mobs, npcs } = await importWith({
      'OUTLAW_MINIBOSS.json': JSON.stringify({
        internalname: 'OUTLAW_MINIBOSS',
        displayname: outlaw,
        recipes: [
          { type: 'drops', name: outlaw, drops: [{ id: 'DIAMOND:1' }] },
          { type: 'npc_shop', cost: ['EMERALD:1'], result: 'DIAMOND:1' },
        ],
      }),
      'PIE.json': JSON.stringify({
        internalname: 'PIE',
        displayname: '§cSpooky Pie (Year §k69§c)',
      }),
      'FISH.json': JSON.stringify({
        internalname: 'FISH',
        displayname: '§f§kObfuscated-1 §8§lBRONZE',
      }),
    })
    const nameOf = (id: string) => items.items.find((item) => item.id === id)?.displayName

    expect(nameOf('OUTLAW_MINIBOSS')).toBe('Mage Outlaw')
    expect(mobs.variants.find((variant) => variant.id === 'OUTLAW_MINIBOSS__0')?.displayName).toBe('Mage Outlaw')
    expect(npcs.offers.find(({ seller }) => seller.id === 'OUTLAW_MINIBOSS')?.seller.displayName).toBe('Mage Outlaw')
    expect(nameOf('PIE')).toBe('Spooky Pie (Year 69)')
    expect(nameOf('FISH')).toBe('Obfuscated-1 BRONZE')
  })

  it('keeps each requirement line as plain text', async () => {
    const { mobs } = await importWith({
      'MINOS_MONSTER.json': JSON.stringify({
        internalname: 'MINOS_MONSTER',
        recipes: [
          {
            type: 'drops',
            extra: ['§cRequirements:', '§7- §fGriffin', '§7Chance: 57.14%', '§7- §aGriffin', '§7Chance: 26.57%'],
            drops: [],
          },
        ],
      }),
    })

    expect(mobs.variants.find((variant) => variant.id === 'MINOS_MONSTER__0')?.requirements).toEqual([
      'Requirements:',
      '- Griffin',
      'Chance: 57.14%',
      '- Griffin',
      'Chance: 26.57%',
    ])
  })

  it('keeps a recipe NEU lists twice once, and recipes that differ apart', async () => {
    const { recipes, npcs } = await importWith({
      'BLADE.json': JSON.stringify({
        internalname: 'BLADE',
        recipe: { A1: 'DIAMOND:2' },
        recipes: [
          { type: 'crafting', A1: 'DIAMOND:2', count: 1 },
          { type: 'crafting', A1: 'DIAMOND:3', count: 1 },
        ],
      }),
      'SELLER_NPC.json': JSON.stringify({
        internalname: 'SELLER_NPC',
        recipes: [
          ['SKYBLOCK_COIN:20000', 'BLADE:1'],
          ['SKYBLOCK_COIN:20000.0', 'BLADE'],
          ['SKYBLOCK_COIN:10000', 'BLADE'],
        ].map(([cost, result]) => ({ type: 'npc_shop', cost: [cost], result })),
      }),
    })

    const blades = [...recipes.recipes, ...npcs.offers].filter(({ output }) => output === 'BLADE')
    expect(blades.map(({ id, costs }) => [id, costs])).toEqual([
      ['BLADE:craft:0', [{ kind: 'item', id: 'DIAMOND', count: 2, slot: 'A1' }]],
      ['BLADE:craft:1', [{ kind: 'item', id: 'DIAMOND', count: 3, slot: 'A1' }]],
      ['BLADE:npc:0', [{ kind: 'coins', amount: 10_000 }]],
      ['BLADE:npc:1', [{ kind: 'coins', amount: 20_000 }]],
    ])
  })

  it("names the Griffin rarity a Mythological mob's tier prefix stands for", async () => {
    const mob = (internalname: string, names: Array<string>) => ({
      [`${internalname}.json`]: JSON.stringify({
        internalname,
        lore: ['§7Mob Types: §2 Mythological§7, §e Humanoid'],
        recipes: names.map((name) => ({ type: 'drops', name, drops: [] })),
      }),
    })
    const { mobs } = await importWith({
      ...mob('MINOS_HUNTER_MONSTER', ['§2Minos Hunter', '§2Exalted Minos Hunter']),
      ...mob('KING_MINOS_MONSTER', ['§2Empyrean King Minos']),
      ...mob('MANTICORE_MONSTER', ['§2Manticore']),
    })

    expect(
      mobs.variants
        .filter((variant) => /MINOS|MANTICORE/.test(variant.id))
        .map(({ id, requirements }) => [id, requirements]),
    ).toEqual([
      ['KING_MINOS_MONSTER__0', ['Mythic Griffin']],
      ['MANTICORE_MONSTER__0', ['Mythic Griffin']],
      ['MINOS_HUNTER_MONSTER__0', ['Common Griffin']],
      ['MINOS_HUNTER_MONSTER__1', ['Legendary Griffin']],
    ])
  })

  it('reads an offer for zero coins as free, and an amount that only parses as zero as invalid', async () => {
    const amounts = ['0.0', '0', '', ' ', '-1', '-1e-999', '1e-999']
    const { npcs } = await importWith({
      'PAT_NPC.json': JSON.stringify({
        internalname: 'PAT_NPC',
        // A count of its own keeps each offer distinct, and its place in the list known.
        recipes: amounts.map((amount, index) => ({
          type: 'npc_shop',
          cost: [`SKYBLOCK_COIN:${amount}`],
          result: `DIAMOND:${index + 1}`,
        })),
      }),
    })

    const offers = npcs.offers.filter(({ seller }) => seller.id === 'PAT_NPC')
    expect(offers.map(({ costs }) => costs)).toEqual(amounts.map(() => []))
    expect(
      offers
        .filter(({ completeness }) => completeness.status === 'complete')
        .map(({ outputCount }) => amounts[outputCount - 1] ?? 'no amount')
        .toSorted(),
    ).toEqual(['0', '0.0'])
  })

  it("corrects the Crypt Lurker's table NEU names after the Crypt Dreadlord, and only that one", async () => {
    const { mobs } = await importWith({
      'CRYPT_LURKER_MONSTER.json': JSON.stringify({
        internalname: 'CRYPT_LURKER_MONSTER',
        recipes: ['§cCrypt Dreadlord', '§cElder Crypt Lurker'].map((name) => ({
          type: 'drops',
          name,
          drops: [],
        })),
      }),
    })

    expect(
      mobs.variants
        .filter((variant) => variant.itemId === 'CRYPT_LURKER_MONSTER')
        .map((variant) => variant.displayName),
    ).toEqual(['Crypt Lurker', 'Elder Crypt Lurker'])
  })

  it("trims a mob variant's name and drops the mob kind that ends it, but no other suffix", async () => {
    const { mobs } = await importWith({
      'SURFER_SC.json': JSON.stringify({
        internalname: 'SURFER_SC',
        recipes: ['§4§lSurfer ', '§cSurfer §7(§3Sea Creature§7)', '§cSurfer (Master Mode)'].map((name) => ({
          type: 'drops',
          name,
          drops: [],
        })),
      }),
    })

    expect(
      mobs.variants.filter((variant) => variant.itemId === 'SURFER_SC').map((variant) => variant.displayName),
    ).toEqual(['Surfer', 'Surfer', 'Surfer (Master Mode)'])
  })

  it("leaves out NEU's item files for collection aggregates, which are no items", async () => {
    const placeholder = (internalname: string, displayname: string) => ({
      [`${internalname}.json`]: JSON.stringify({
        internalname,
        displayname,
        lore: ['§f§lCOMMON'],
      }),
    })
    const { items } = await importWith({
      ...placeholder('MUSHROOM_COLLECTION', '§fMushroom'),
      ...placeholder('GEMSTONE_COLLECTION', '§9Gemstone'),
    })

    expect(items.items.filter((item) => item.id.endsWith('_COLLECTION'))).toEqual([])
  })

  it('makes each tier of a multi-tier mob its own variant', async () => {
    const { mobs } = await importDirectory(sources, importedAt)

    expect(
      mobs.variants
        .filter((variant) => variant.itemId === 'CRYSTAL_SENTRY_MONSTER')
        .map(({ id, level }) => ({ id, level })),
    ).toEqual([
      { id: 'CRYSTAL_SENTRY_MONSTER__0', level: 10 },
      { id: 'CRYSTAL_SENTRY_MONSTER__1', level: 25 },
    ])
    expect(
      mobs.drops
        .filter((source) => source.mob.startsWith('CRYSTAL_SENTRY_MONSTER__'))
        .map(({ mob, chance }) => ({ mob, chance })),
    ).toEqual([
      {
        mob: 'CRYSTAL_SENTRY_MONSTER__0',
        chance: { kind: 'parsed', percent: 50 },
      },
      {
        mob: 'CRYSTAL_SENTRY_MONSTER__1',
        chance: { kind: 'parsed', percent: 75 },
      },
    ])
  })

  it('turns a trade into one cost, ranged when the file gives min and max', async () => {
    const { recipes } = await importDirectory(sources, importedAt)

    expect(
      recipes.recipes
        .filter((recipe) => recipe.kind === 'trade')
        .map(({ id, outputCount, costs }) => ({ id, outputCount, costs })),
    ).toEqual([
      {
        id: 'EMERALD:trade:0',
        outputCount: 1,
        costs: [{ kind: 'item', id: 'LOG-1', count: 65, maxCount: 76 }],
      },
      {
        id: 'EMERALD:trade:1',
        outputCount: 1,
        costs: [{ kind: 'item', id: 'ENCHANTED_DIAMOND', count: 2 }],
      },
      {
        id: 'EMERALD:trade:2',
        outputCount: 1,
        costs: [{ kind: 'item', id: 'DIAMOND', count: 1 }],
      },
    ])
  })

  it('keeps a recipe with a cost it cannot represent as incomplete, with its valid costs', async () => {
    const { recipes, npcs, meta } = await importWith({
      'ODDITY.json': JSON.stringify({
        internalname: 'ODDITY',
        recipes: [
          { type: 'forge', inputs: ['DIAMOND:2', 'DIAMOND:lots'] },
          { type: 'trade', cost: 'SKYBLOCK_COIN:3', result: 'ODDITY' },
          { type: 'trade', result: 'ODDITY' },
          { type: 'trade', cost: '', result: 'ODDITY:2' },
          {
            type: 'npc_shop',
            cost: ['DIAMOND:1', 'SKYBLOCK_COIN:-2'],
            result: 'ODDITY',
          },
          { type: 'npc_shop', cost: [], result: 'ODDITY' },
          // Without an identifiable output there is no recipe to mark.
          { type: 'katgrade', input: 'DIAMOND', coins: 5 },
          { type: 'trade', cost: 'DIAMOND:x', result: 'ODDITY:x' },
        ],
      }),
    })
    const oddities = [...recipes.recipes, ...npcs.offers].flatMap(({ id, output, costs, completeness }) =>
      output === 'ODDITY' ? [{ id, costs, completeness }] : [],
    )

    expect(oddities).toEqual([
      {
        id: 'ODDITY:forge:0',
        costs: [{ kind: 'item', id: 'DIAMOND', count: 2 }],
        completeness: {
          status: 'incomplete',
          issues: [{ kind: 'invalid-cost', text: 'DIAMOND:lots' }],
        },
      },
      {
        id: 'ODDITY:trade:0',
        costs: [],
        completeness: {
          status: 'incomplete',
          issues: [{ kind: 'invalid-cost', text: 'SKYBLOCK_COIN:3' }],
        },
      },
      {
        id: 'ODDITY:trade:1',
        costs: [],
        completeness: {
          status: 'incomplete',
          issues: [{ kind: 'missing-cost' }],
        },
      },
      {
        id: 'ODDITY:trade:2',
        costs: [],
        completeness: {
          status: 'incomplete',
          issues: [{ kind: 'missing-cost' }],
        },
      },
      // Offers order by seller and then cost, so the one without costs comes first.
      {
        id: 'ODDITY:npc:0',
        costs: [],
        completeness: {
          status: 'incomplete',
          issues: [{ kind: 'missing-cost' }],
        },
      },
      {
        id: 'ODDITY:npc:1',
        costs: [{ kind: 'item', id: 'DIAMOND', count: 1 }],
        completeness: {
          status: 'incomplete',
          issues: [{ kind: 'invalid-cost', text: 'SKYBLOCK_COIN:-2' }],
        },
      },
    ])
    // Every left-out cost is still listed, and so is every recipe without an output.
    expect(meta.skipped.filter((entry) => entry.file === 'items/ODDITY.json')).toEqual([
      {
        kind: 'ingredient',
        file: 'items/ODDITY.json',
        reason: 'Ingredient is not an item id with a positive whole count: DIAMOND:lots',
      },
      {
        kind: 'ingredient',
        file: 'items/ODDITY.json',
        reason: 'Coins are not a valid ingredient here: SKYBLOCK_COIN:3',
      },
      {
        kind: 'ingredient',
        file: 'items/ODDITY.json',
        reason: 'Coin amount is not zero or more: SKYBLOCK_COIN:-2',
      },
      {
        kind: 'recipe',
        file: 'items/ODDITY.json',
        reason: 'Kat upgrade is missing its output pet.',
      },
      {
        kind: 'recipe',
        file: 'items/ODDITY.json',
        reason: 'Trade result is not an item: ODDITY:x',
      },
    ])
  })

  it('keeps a Kat upgrade with a cost it cannot represent, and lists one a Kat chain cannot follow', async () => {
    const sheep = (order: number, rarity: string, upgrades: ReadonlyArray<JsonObject>) => ({
      [`SHEEP;${order}.json`]: JSON.stringify({
        internalname: `SHEEP;${order}`,
        displayname: '[Lvl {LVL}] Sheep',
        nbttag: petTag('SHEEP', rarity),
        recipes: upgrades.map((upgrade) => ({ type: 'katgrade', output: `SHEEP;${order}`, ...upgrade })),
      }),
    })
    const result = await importWith({
      ...sheep(1, 'UNCOMMON', [
        { items: ['DIAMOND:1'] },
        { input: 'DIAMOND' },
        { input: 'SHEEP;2' },
        // No coins at all is a free upgrade, as NEU writes the Bee pet's.
        { input: 'SHEEP;0', coins: 0 },
        { input: 'SHEEP;0', coins: 5 },
        { input: 'SHEEP;0', output: 'DIAMOND' },
      ]),
      ...sheep(2, 'RARE', [{ input: 'SHEEP;1', coins: -3 }]),
      ...sheep(3, 'EPIC', [{ input: 'SHEEP;2', coins: 'lots', items: ['DIAMOND:x'] }]),
    })

    expect(result.pets.upgrades.map(({ id, costs, completeness }) => ({ id, costs, completeness }))).toEqual([
      {
        id: 'SHEEP;1:kat:0',
        costs: [{ kind: 'item', id: 'SHEEP;0', count: 1 }],
        completeness: { status: 'complete' },
      },
      {
        id: 'SHEEP;2:kat:0',
        costs: [{ kind: 'item', id: 'SHEEP;1', count: 1 }],
        completeness: { status: 'incomplete', issues: [{ kind: 'invalid-cost', text: '-3' }] },
      },
      {
        id: 'SHEEP;3:kat:0',
        costs: [{ kind: 'item', id: 'SHEEP;2', count: 1 }],
        completeness: {
          status: 'incomplete',
          issues: [
            { kind: 'invalid-cost', text: 'DIAMOND:x' },
            { kind: 'invalid-cost', text: 'lots' },
          ],
        },
      },
    ])
    expect(result.meta.skipped.filter(({ file }) => file.startsWith('items/SHEEP'))).toEqual([
      ...[
        ['items/SHEEP;2.json', 'Kat coin amount is not zero or more: -3'],
        ['items/SHEEP;3.json', 'Ingredient is not an item id with a positive whole count: DIAMOND:x'],
        ['items/SHEEP;3.json', 'Kat coin amount is not zero or more: lots'],
      ].map(([file, reason]) => ({ kind: 'ingredient', file, reason })),
      ...[
        "The Kat upgrade to SHEEP;1 doesn't cost exactly one pet.",
        "The Kat upgrade to SHEEP;1 doesn't cost exactly one pet.",
        "The Kat upgrade to SHEEP;1 doesn't cost a pet of a lower rarity.",
        'The Kat upgrade to SHEEP;1 comes after another upgrade to that pet.',
        'The Kat upgrade to DIAMOND makes no pet.',
      ].map((reason) => ({ kind: 'recipe', file: 'items/SHEEP;1.json', reason })),
    ])
    expect(() => checkData(result)).not.toThrow()
  })

  it('keeps an ingredient with no item file as a cost of an incomplete recipe', async () => {
    const { recipes, meta } = await importWith({
      'GADGET.json': JSON.stringify({
        internalname: 'GADGET',
        recipes: [
          {
            type: 'crafting',
            A1: 'DIAMOND:1',
            B2: 'NO_SUCH_ITEM:3',
            C3: 'DIAMOND:x',
          },
          { type: 'crafting', A1: 'DIAMOND:9' },
        ],
      }),
    })

    expect(
      recipes.recipes
        .filter((recipe) => recipe.output === 'GADGET')
        .map(({ costs, completeness }) => ({ costs, completeness })),
    ).toEqual([
      {
        costs: [
          { kind: 'item', id: 'DIAMOND', count: 1, slot: 'A1' },
          { kind: 'item', id: 'NO_SUCH_ITEM', count: 3, slot: 'B2' },
        ],
        completeness: {
          status: 'incomplete',
          // Issues found while parsing come first.
          issues: [
            { kind: 'invalid-cost', text: 'DIAMOND:x', slot: 'C3' },
            { kind: 'unknown-item', id: 'NO_SUCH_ITEM', slot: 'B2' },
          ],
        },
      },
      {
        costs: [{ kind: 'item', id: 'DIAMOND', count: 9, slot: 'A1' }],
        completeness: { status: 'complete' },
      },
    ])
    // The fixture's own incomplete craft, and this one.
    expect(meta.counts.incompleteRecipes).toBe(2)
  })

  it('reports a recipe of a type it does not know', async () => {
    const { recipes, meta } = await importDirectory(sources, importedAt)

    expect(recipes.recipes.filter((recipe) => recipe.output === 'LOG-1')).toEqual([])
    expect(meta.skipped).toContainEqual({
      kind: 'recipe',
      file: 'items/LOG-1.json',
      reason: 'Recipe type is not supported: brewing',
    })
  })

  it('writes valid, byte-identical output for the same input', async () => {
    const first = await importDirectory(sources, importedAt)
    const second = await importDirectory(sources, importedAt)

    const texts = dataTexts(first)
    expect(dataTexts(second)).toEqual(texts)
    for (const name of DATA_NAMES) {
      expect(JSON.parse(texts[dataFile(name)] ?? '')).toEqual(first[name])
    }
    expect(iconsText(second.icons)).toBe(iconsText(first.icons))
    expect(JSON.parse(iconsText(first.icons))).toEqual(first.icons)
    // File-name order decides item order, whatever order the file system lists them in.
    const ids = first.items.items.map((item) => item.id)
    expect(ids).toEqual([...ids].sort())
    expect(Object.keys(first.icons.icons)).toEqual(ids)
    // One record per line keeps a data refresh reviewable as a diff.
    expect(texts[dataFile('items')]?.split('\n')).toContain(`${JSON.stringify(first.items.items[0])},`)
    expect(first.meta).toMatchObject({
      importedAt,
      counts: {
        items: 34,
        dropSources: 10,
        recipes: { craft: 4, forge: 1, kat: 1, npc: 4, trade: 3 },
      },
    })
  })

  it('takes each glyph from the first font provider that draws it, and only the symbols items use', async () => {
    const { iconManifest, icons, meta } = await importWith({
      'CHARM.json': JSON.stringify({
        internalname: 'CHARM',
        displayname: '\u00A7aLucky \u2618 Charm',
        lore: ['\u00A77Ticks \u2714, hearts \u2764 and \u262F', 'A bone: \uD83E\uDDB4 \u2019'],
      }),
    })
    const glyph = (char: string) => iconManifest.glyphs.find((entry) => entry.char === char)

    // Every cell of a pack glyph sheet, the tick beside the symbol included.
    expect(iconManifest.glyphs.flatMap(({ char, source }) => (source === 'pack' ? char : []))).toEqual([
      '\uE084',
      '\u2714',
      '\uE00D',
      '\uE003',
      '\uE051',
    ])
    expect(glyph('\uE084')).toEqual({
      source: 'pack',
      char: '\uE084',
      id: expect.stringMatching(/^[0-9a-f]{64}$/),
      recipe: {
        texture: 'hypixel_skyblock:gui/mobs',
        columns: 2,
        rows: 1,
        column: 0,
        row: 0,
        scale: 2,
      },
    })
    // The heart is on both Minecraft sheets; the first wins.
    expect(glyph('\u2764')).toMatchObject({
      source: 'minecraft',
      recipe: {
        texture: 'minecraft:font/nonlatin_european',
        ascent: 7,
        height: 8,
      },
    })
    expect(glyph('\u262F')).toMatchObject({
      source: 'minecraft',
      recipe: { texture: 'minecraft:font/accented', ascent: 10, height: 12 },
    })
    expect(glyph('\u2618')).toMatchObject({
      source: 'unifont',
      recipe: { bits: '3'.repeat(32) },
    })
    // Unused symbols, letters and quotes stay text, whoever draws them.
    expect(iconManifest.glyphs.filter(({ source }) => source !== 'pack').map(({ char }) => char)).toEqual([
      '\u2764',
      '\u262F',
      '\u2618',
      '\uD83E\uDDB4',
    ])
    expect(icons.glyphs).toEqual(Object.fromEntries(iconManifest.glyphs.map(({ char, id }) => [char, id])))
    // A character beyond the Basic Multilingual Plane is one key of the table.
    expect(IconsDataSchema.safeParse(icons).success).toBe(true)
    expect(meta.unifont).toEqual(minecraft.unifont.pin)
    expect(iconManifest.unifont).toEqual(minecraft.unifont.pin)
  })

  it('reads the digits from the ascii sheet into a table of their own, leaving digits in item text as text', async () => {
    const { iconManifest, icons } = await importWith({
      'STACK.json': JSON.stringify({
        internalname: 'STACK',
        displayname: 'Stack of 64',
        lore: ['Holds 1234567890 \u2764'],
      }),
    })

    expect(iconManifest.digits.map(({ char, source, recipe }) => [char, source, recipe])).toEqual(
      Array.from('0123456789').map((char, column) => [
        char,
        'minecraft',
        {
          texture: 'minecraft:font/ascii',
          columns: 10,
          rows: 1,
          column,
          row: 0,
          ascent: 7,
          height: 8,
        },
      ]),
    )
    expect(icons.digits).toEqual(Object.fromEntries(iconManifest.digits.map(({ char, id }) => [char, id])))
    expect(Object.keys(icons.glyphs).filter((char) => /\d/.test(char))).toEqual([])
    expect(icons.glyphs).toHaveProperty('\u2764')
  })

  describe('stat table', () => {
    /**
     * Builds an item file whose lore is the given lines.
     *
     * @param id - The item's id, which also names the file.
     * @param lore - The raw lore lines, with formatting codes.
     * @returns The file, by name, for {@link importWith}.
     */
    const itemFile = (id: string, lore: Array<string>) => ({
      [`${id}.json`]: JSON.stringify({ internalname: id, lore }),
    })

    it('gives each stat the pack glyph that precedes its name and the colour of its stat lines', async () => {
      const { lore } = await importDirectory(sources, importedAt)

      expect(lore.stats['Strength']).toEqual({
        glyph: '\uE00D',
        colour: 'c',
      })
      expect(lore.stats['Intelligence']).toEqual({
        glyph: '\uE003',
        colour: 'b',
      })
    })

    it('takes the colour most stat lines use, and reports each line that disagrees', async () => {
      const { lore, meta } = await importWith({
        ...itemFile('WAND', ['\u00A77Intelligence: \u00A7b+50']),
        ...itemFile('WISP', ['\u00A77Intelligence: \u00A7a+25']),
      })

      expect(lore.stats['Intelligence']?.colour).toBe('b')
      expect(meta.skipped).toContainEqual({
        kind: 'stat',
        file: 'items/WISP.json',
        reason: 'Stat Intelligence is coloured a on this line, but b on most; it takes b.',
      })
    })

    it('rejects the import when two colours are equally common for a stat, naming the stat and both', async () => {
      await expect(importWith(itemFile('WISP', ['\u00A77Intelligence: \u00A7a+25']))).rejects.toThrow(
        'Stat Intelligence is coloured a and b equally often',
      )
    })

    it("gives a family's fortune the family's glyph, and keeps its own colour", async () => {
      const { lore } = await importWith(
        itemFile('HOE', [
          '\u00A77Farming Fortune: \u00A76+10',
          '\u00A77Melon Slice Fortune: \u00A7e+5',
          '',
          '\u00A77Grants \u00A76+5\uE051 Farming Fortune \u00A77and \u00A76+5\u2618 Melon Slice Fortune\u00A77.',
        ]),
      )

      expect(lore.stats['Melon Slice Fortune']).toEqual({
        glyph: '\uE051',
        colour: 'e',
      })
    })

    it('reports a fortune with no glyph of its own and no family', async () => {
      const { lore, meta } = await importWith(itemFile('LAMP', ['\u00A77Moonglow Fortune: \u00A76+5']))

      expect(lore.stats['Moonglow Fortune']).toEqual({ colour: '6' })
      expect(meta.skipped).toContainEqual({
        kind: 'stat',
        file: 'items/LAMP.json',
        reason: expect.stringContaining('FORTUNE_FAMILIES'),
      })
    })

    it('gives a stat with no pack glyph the ordinary symbol that precedes its name', async () => {
      const { lore } = await importWith(itemFile('SCROLL', ['\u00A77Combat Wisdom: \u00A73+5']))

      // The fixture's Reaper Falchion writes "+45\u262F Combat Wisdom" in its text.
      expect(lore.stats['Combat Wisdom']).toEqual({
        glyph: '\u262F',
        colour: '3',
      })
    })
  })

  it('reports a recipe or drop whose item has no item file', async () => {
    const trade = { type: 'trade', cost: 'DIAMOND:1', result: 'NO_SUCH_ITEM' }
    const { mobs, recipes, meta } = await importWith({
      'TRADER.json': JSON.stringify({
        internalname: 'TRADER',
        recipes: [trade],
      }),
    })

    expect(recipes.recipes.map((recipe) => recipe.output)).not.toContain('NO_SUCH_ITEM')
    expect(meta.skipped).toContainEqual({
      kind: 'recipe',
      file: 'items/TRADER.json',
      reason: 'Recipe is for an item that has no item file: NO_SUCH_ITEM',
    })
    // Coins are not an item, so a mob's coin drop has nothing to be a source of.
    expect(mobs.drops.map((source) => source.item)).not.toContain('SKYBLOCK_COIN')
    expect(meta.skipped).toContainEqual({
      kind: 'drop',
      file: 'items/DIAMOND_GOBLIN_MONSTER.json',
      reason: 'Drop is of an item that has no item file: SKYBLOCK_COIN',
    })
  })

  it('keeps a pet type only when the record is a pet by both its name and its NBT', async () => {
    const { items } = await importWith({
      // No rarity line in the lore, as NEU writes the Bingo pet.
      'BINGO;4.json': JSON.stringify({
        internalname: 'BINGO;4',
        displayname: '§7[Lvl {LVL}] Bingo',
        nbttag: petTag('BINGO', 'LEGENDARY'),
        lore: ['§8when the pet is not summoned!'],
      }),
      // A fixed level instead of the placeholder.
      'MONTEZUMA;2.json': JSON.stringify({
        internalname: 'MONTEZUMA;2',
        displayname: '§7[Lvl 100] §9Montezuma',
        nbttag: petTag('MONTEZUMA', 'RARE'),
        lore: ['§9§lRARE'],
      }),
      // The placeholder without pet NBT.
      'LOOKALIKE;1.json': JSON.stringify({
        internalname: 'LOOKALIKE;1',
        displayname: '§7[Lvl {LVL}] §aLookalike',
        lore: ['§a§lUNCOMMON'],
      }),
    })
    const item = (id: string) => items.items.find((entry) => entry.id === id)

    expect(item('BINGO;4')).toMatchObject({
      displayName: 'Bingo',
      rarity: 'LEGENDARY',
      category: 'pet',
    })
    expect(item('MONTEZUMA;2')).toMatchObject({
      displayName: '[Lvl 100] Montezuma',
      rarity: 'RARE',
      category: 'item',
    })
    expect(item('LOOKALIKE;1')).toMatchObject({ displayName: 'Lookalike', category: 'item' })
  })

  it("stores each pet's placeholder values at both ends of its level range, 101 to 200 for a curved dragon", async () => {
    const { pets } = await importDirectory(sources, importedAt)
    const pet = (id: string) => pets.pets.find((entry) => entry.id === id)

    // The values petnums gives the Rare Armadillo, one of them falling with level.
    expect(pet('ARMADILLO;2')?.levels).toEqual({
      min: 1,
      max: 100,
      values: {
        DEFENSE: { atMin: 2, atMax: 200 },
        '0': { atMin: 59.8, atMax: 40 },
      },
    })
    // The Legendary Golden Dragon's "101:200:1" curve.
    expect(pet('GOLDEN_DRAGON;4')?.levels).toEqual({
      min: 101,
      max: 200,
      values: {
        STRENGTH: { atMin: 25, atMax: 50 },
        BONUS_ATTACK_SPEED: { atMin: 25, atMax: 50 },
        MAGIC_FIND: { atMin: 5, atMax: 10 },
        '0': { atMin: 5.05, atMax: 10 },
        '1': { atMin: 0.25, atMax: 0.5 },
        '2': { atMin: 2.5, atMax: 5 },
        '3': { atMin: 0.125, atMax: 0.25 },
        '4': { atMin: 126.2, atMax: 250 },
      },
    })
    // The lore keeps its placeholders, and a pet without any has no values.
    expect(pet('ARMADILLO;2')?.lore).toContain('Defense: +{DEFENSE}')
    // The only rarity of its pet here has no family either.
    expect(pet('ARMADILLO;2')).not.toHaveProperty('family')
    expect(pet('SHEEP;0')).toEqual({
      id: 'SHEEP;0',
      family: { kind: 'pet', key: 'pet:SHEEP', base: 'Sheep', order: 0 },
      lore: ['Alchemy Pet', '', 'COMMON'],
    })
  })

  it("reads a pet's rarity past Mythic from its id, as NEU numbers the Special Phoenix 7", async () => {
    const petnums = await readPetNums(fixture)
    const nums = { otherNums: [], statNums: { STRENGTH: 1 } }
    const { pets } = await importWith(
      {
        'PHOENIX;7.json': JSON.stringify({
          internalname: 'PHOENIX;7',
          displayname: '§7[Lvl {LVL}] §cPhoenix',
          lore: ['§7Strength: §c+{STRENGTH}', '', '§c§lSPECIAL PET'],
          itemid: 'minecraft:skull',
          nbttag: String.raw`{ExtraAttributes:{id:"PHOENIX;7",petInfo:"{\"type\":\"PHOENIX\"}"}}`,
        }),
      },
      {
        ...petnums,
        PHOENIX: { SPECIAL: { '1': nums, '100': nums } },
      },
    )

    expect(pets.pets.find(({ id }) => id === 'PHOENIX;7')?.levels).toEqual({
      min: 1,
      max: 100,
      values: { STRENGTH: { atMin: 1, atMax: 1 } },
    })
  })

  it('reads lore as text, whatever word a rarity line starts with', async () => {
    const { items } = await importWith({
      'ODD.json': JSON.stringify({
        internalname: 'ODD',
        lore: ['constructor'],
      }),
    })

    expect(items.items.find((item) => item.id === 'ODD')).toMatchObject({
      rarity: 'UNKNOWN',
    })
  })

  describe('with files that cannot be imported', () => {
    it('reports a file that is not JSON or names no item, and imports the rest', async () => {
      const { items, meta } = await importWith({
        'BROKEN.json': '{ "oops"',
      })

      expect(items.items).toHaveLength(34)
      expect(meta.skipped).toContainEqual({
        kind: 'file',
        file: 'items/BROKEN.json',
        reason: expect.stringContaining('JSON'),
      })
    })

    it('rejects the import when more than a tenth of the item files fail', async () => {
      // Four of thirty-six files. Skipped ingredients, offers, and drops never count.
      await expect(
        importWith({
          'BROKEN.json': '{ "oops"',
          'EMPTY.json': '',
          'NAMELESS.json': '{}',
          'UNNAMED.json': '{}',
        }),
      ).rejects.toThrow(
        /4 of 38 item files failed[^]*items\/BROKEN\.json[^]*items\/EMPTY\.json[^]*items\/NAMELESS\.json: The file has no internalname\./,
      )
    })

    const book = (id: string, lore: Array<string>) => ({
      [`${id}.json`]: JSON.stringify({
        internalname: id,
        displayname: '§aEnchanted Book',
        lore,
      }),
    })
    const layout = ['§8Combinable in Anvil', '', '§9Smite I', '§7Increases damage.']

    it('leaves out a craft the game removed, and rejects the import once NEU changes it', async () => {
      const venomous = (recipe?: Record<string, string | number>) =>
        importWith({
          'VENOMOUS;4.json': JSON.stringify({
            internalname: 'VENOMOUS;4',
            displayname: '§aEnchanted Book',
            lore: ['§8Combinable in Anvil', '', '§9Venomous IV'],
            ...(recipe && { recipe }),
          }),
        })
      const removed = {
        B2: 'PAPER:8',
        B3: 'PAPER:8',
        C2: 'PAPER:8',
        C3: 'ENCHANTED_SPIDER_EYE:8',
      }
      const { recipes, meta } = await venomous(removed)
      expect(recipes.recipes.filter(({ output }) => output === 'VENOMOUS;4')).toEqual([])
      expect(meta.skipped).toContainEqual({
        kind: 'recipe',
        file: 'items/VENOMOUS;4.json',
        reason: 'The game removed the craft of this book: VENOMOUS;4',
      })
      const changed = 'NEU no longer has the craft of VENOMOUS;4'
      await expect(venomous()).rejects.toThrow(changed)
      await expect(venomous({ ...removed, C3: 'PAPER:8' })).rejects.toThrow(changed)
      await expect(venomous({ ...removed, count: 2 })).rejects.toThrow(changed)
    })

    it("rejects the import when a levelled book's lore breaks the layout its name is read from", async () => {
      await expect(importWith(book('SMITE;1', layout))).resolves.toBeDefined()
      await expect(importWith(book('SMITE;1', ['§9Smite I', '§7Increases damage.']))).rejects.toThrow(
        'Enchanted book SMITE;1',
      )
      await expect(importWith(book('SMITE;4000', layout))).rejects.toThrow('Enchanted book SMITE;4000')
    })

    const withSources = (...lines: Array<string>) => [...layout, '', '§7Sources:', ...lines]

    it('imports a levelled book whose source lines all have a place', async () => {
      await expect(importWith(book('SMITE;1', withSources('§7 - Catacombs (I)')))).resolves.toBeDefined()
    })

    it('places the Sphinx source line that Looting VII names', async () => {
      await expect(importWith(book('SMITE;1', withSources('§7 - Sphinx (VII)')))).resolves.toBeDefined()
    })

    it.each([
      ['on a later line', ' - Catacombs (I)', ' - New Source (I)'],
      ['past the level', ' - New Source (V)'],
      ['on a carried line', 'I-II: Catacombs,', 'New Source'],
    ])(
      "rejects the import when a levelled book's source line names a source the table lacks: %s",
      async (_, ...lines) => {
        await expect(importWith(book('SMITE;1', withSources(...lines)))).rejects.toThrow(`SMITE;1: ${lines.at(-1)}`)
      },
    )

    it.each([' - Catacombs', ' - Catacombs (IIX)', ' - Catacombs (V-I)'])(
      "rejects the import when a levelled book's source line doesn't parse: %s",
      async (line) => {
        await expect(importWith(book('SMITE;1', withSources(line)))).rejects.toThrow(`SMITE;1: ${line}`)
      },
    )

    it('names every unplaced source line in one failure', async () => {
      await expect(
        importWith({
          ...book('SMITE;1', withSources(' - New One (I)')),
          ...book('SMITE;2', withSources(' - New Two (II)')),
        }),
      ).rejects.toThrow(/SMITE;1: {2}- New One \(I\)\n- SMITE;2: {2}- New Two/)
    })

    it('rejects the import when no item file parses', async () => {
      const directory = await mkdtemp(join(tmpdir(), 'emerald-neu-'))
      try {
        await mkdir(join(directory, 'items'))
        await expect(importDirectory({ ...sources, neu: { ...sources.neu, directory } }, importedAt)).rejects.toThrow(
          'No item file could be imported',
        )
      } finally {
        await rm(directory, { recursive: true })
      }
    })

    it('reports a file with a record that does not fit the model, and imports the rest', async () => {
      // Half a second parses without a throw, and a forge duration is whole seconds.
      const forge = { type: 'forge', inputs: ['DIAMOND:1'], duration: 1.5 }
      const { items, recipes, meta } = await importWith({
        'HALF.json': JSON.stringify({ internalname: 'HALF', recipes: [forge] }),
      })

      // Nothing of the file is kept, not even its valid item.
      expect(items.items).toHaveLength(34)
      expect(recipes.recipes.map((recipe) => recipe.output)).not.toContain('HALF')
      expect(meta.skipped).toContainEqual({
        kind: 'file',
        file: 'items/HALF.json',
        reason:
          'A forge recipe for HALF does not fit the model:\n✖ Invalid input: expected int, received number\n  → at durationSeconds',
      })
    })

    it.each([
      ['a field', { info: 'https://example.com' }, 'expected array, received string\n  → at info'],
      ['a recipe', { recipes: [{ type: 'forge', count: '1' }] }, 'expected number, received string\n  → at count'],
    ])('reports a file where %s has another shape than the importer reads', async (_, fields, problem) => {
      const { items, meta } = await importWith({ 'ODD.json': JSON.stringify({ internalname: 'ODD', ...fields }) })

      expect(items.items).toHaveLength(34)
      expect(meta.skipped).toContainEqual({
        kind: 'file',
        file: 'items/ODD.json',
        reason: `It does not fit the shape the importer reads:\n✖ Invalid input: ${problem}`,
      })
    })

    it.each([
      ['a null recipe', { recipes: [null] }, 'A recipe of the file is null.'],
      ['an ingredient', { recipes: [{ type: 'forge', inputs: [1] }] }, 'Its ingredient is not text: 1'],
      ['an item id', { itemid: 5 }, 'Its itemid is not text: 5'],
    ])('reports a file where %s cannot be used', async (_, fields, reason) => {
      const { items, meta } = await importWith({ 'ODD.json': JSON.stringify({ internalname: 'ODD', ...fields }) })

      expect(items.items).toHaveLength(34)
      expect(meta.skipped).toContainEqual({ kind: 'file', file: 'items/ODD.json', reason })
    })

    it.each([
      ['Kat upgrade', 'recipe', { type: 'katgrade', items: 'X' }, 'Kat upgrade is missing its output pet.'],
      ['trade', 'recipe', { type: 'trade', result: 'A:0', cost: 2 }, 'Trade result is not an item: A:0'],
      ['offer', 'offer', { type: 'npc_shop', cost: 'X' }, 'Offer result is not an item: undefined'],
      ['listed result', 'offer', { type: 'npc_shop', result: ['x', ':', 0] }, 'Offer result is not an item: x,:,0'],
      [
        'drop',
        'drop',
        { type: 'drops', drops: [{ id: [':'], chance: 5 }] },
        'Drop is not an item id with a positive whole count: :',
      ],
    ])('leaves out a %s without a usable item, whatever else it holds', async (_, kind, recipe, reason) => {
      const diamond = await diamondFile()
      const plain = await importWith({})

      const { items, recipes, pets, npcs, meta } = await importWith({
        'DIAMOND.json': JSON.stringify({ ...diamond, recipes: [recipe] }),
      })

      expect(items).toEqual(plain.items)
      expect(recipes.recipes).toEqual(plain.recipes.recipes)
      expect(pets).toEqual(plain.pets)
      expect(npcs.offers).toEqual(plain.npcs.offers)
      expect(meta.skipped).toContainEqual({ kind, file: 'items/DIAMOND.json', reason })
    })

    it('keeps an item that others need when a field it has no use for is odd', async () => {
      const diamond = await diamondFile()
      // A text damage value, an island of an item that is no NPC, and a key no reader knows.
      const odd = { ...diamond, damage: '0', island: 42, x: 'far', ['__proto__']: 1 }
      const plain = await importWith({})

      const { items, lore, recipes, npcs, meta } = await importWith({ 'DIAMOND.json': JSON.stringify(odd) })

      expect(items).toEqual(plain.items)
      expect(lore).toEqual(plain.lore)
      expect(recipes).toEqual(plain.recipes)
      expect(npcs).toEqual(plain.npcs)
      expect(meta.skipped).toEqual(plain.meta.skipped)
    })

    it('reads past a field that nests deeper than the call stack', async () => {
      const nested = '['.repeat(50_000) + ']'.repeat(50_000)
      const { items } = await importWith({ 'DEEP.json': `{"internalname":"DEEP","extra":${nested}}` })

      expect(items.items.find(({ id }) => id === 'DEEP')).toBeDefined()
    })

    it('reads a null field as absent', async () => {
      const recipe = { A1: 'DIAMOND:2', A2: null, count: null }
      const file = { internalname: 'NULLS', displayname: null, lore: null, info: null, recipe, recipes: null }
      const { items, lore, recipes } = await importWith({ 'NULLS.json': JSON.stringify(file) })

      expect(items.items.find(({ id }) => id === 'NULLS')).toMatchObject({ displayName: 'NULLS' })
      expect(lore.lore.find(({ id }) => id === 'NULLS')).toMatchObject({ lines: [], wikiLinks: [] })
      expect(recipes.recipes.find(({ output }) => output === 'NULLS')).toMatchObject({ kind: 'craft', outputCount: 1 })
    })

    it('rejects the import when a pet placeholder has no value in petnums, naming the pet', async () => {
      const armadillo: { lore: Array<string> } = JSON.parse(
        await readFile(join(fixture, 'items', 'ARMADILLO;2.json'), 'utf8'),
      )
      // petnums gives the Rare Armadillo a Defense, but no Speed.
      const lore = [...armadillo.lore, '§7Speed: §a+{SPEED}']

      await expect(
        importWith({
          'ARMADILLO;2.json': JSON.stringify({ ...armadillo, lore }),
        }),
      ).rejects.toThrow(
        'Pet ARMADILLO;2 has the placeholder {SPEED}, which petnums does not give for ARMADILLO at RARE.',
      )
    })

    it('rejects the import when an item that is no pet has a value placeholder', async () => {
      const diamond = await diamondFile()
      await expect(
        importWith({ 'DIAMOND.json': JSON.stringify({ ...diamond, lore: ['Speed: +{SPEED}'] }) }),
      ).rejects.toThrow('Item DIAMOND has the placeholder {SPEED}, but it is no pet, or its id names no rarity.')
    })

    it('rejects the import when a petnums entry is never used, naming the pet', async () => {
      const petnums: PetNums = JSON.parse(await readFile(join(fixture, 'constants', 'petnums.json'), 'utf8'))
      const rare = petnums.ARMADILLO?.RARE

      await expect(importWith({}, { ...petnums, ARMADILLO: { RARE: rare, EPIC: rare } })).rejects.toThrow(
        'petnums gives ARMADILLO at EPIC, but no pet item uses it.',
      )
    })

    it('rejects the import when the SkyShards data does not match NEU', async () => {
      const directory = await mkdtemp(join(tmpdir(), 'emerald-no-shards-'))
      try {
        await expect(
          importDirectory(
            {
              ...sources,
              skyshards: {
                ...sources.skyshards,
                directory: await writeNoShards(directory),
              },
            },
            importedAt,
          ),
        ).rejects.toThrow(
          'Shard C1 is missing from public/fusion-properties.json, src/desc.json, public/fusion-data.json.',
        )
      } finally {
        await rm(directory, { recursive: true })
      }
    })

    it('rejects the import when two files name the same item', async () => {
      await expect(
        importWith({
          'COPY.json': JSON.stringify({ internalname: 'DIAMOND' }),
        }),
      ).rejects.toThrow('Item id DIAMOND is taken twice.')
    })
  })
})
