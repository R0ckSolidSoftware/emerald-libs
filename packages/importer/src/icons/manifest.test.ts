import { describe, expect, it } from 'vitest'
import { assetIdentity, canonicalJson, createManifest, GLYPH_REVISION, validateManifest } from './manifest.ts'
import type { IconSources } from './manifest.ts'
import type { FontGlyph } from '../sources/minecraft/glyphs.ts'
import type { UnifontRelease } from '../sources/minecraft/unifont.ts'
import type { IconResolution } from './icons.ts'
import { FIXTURE_SOURCES, FIXTURE_UNIFONT, fixtureManifest } from './manifest-fixture.test-helper.ts'
import type { GeometryRecipe, RenderingRecipe, SpriteRecipe } from '../sources/minecraft/recipes.ts'

it('normalizes source comments out of geometry without changing render identity', () => {
  const fence: GeometryRecipe = {
    kind: 'model',
    model: 'minecraft:block/fence',
    gui: { rotation: [30, 225, 0], translation: [0, 0, 0], scale: [1, 1, 1] },
    tints: [],
    elements: [
      {
        from: [0, 0, 0],
        to: [4, 16, 4],
        faces: {
          north: {
            texture: 'minecraft:block/stone',
            atlas: 'minecraft:blocks',
          },
        },
      },
    ],
  }
  const geometry: RenderingRecipe = { frame: 0, glint: false, parts: [fence] }
  const annotated = {
    ...geometry,
    parts: [
      {
        ...fence,
        elements: fence.elements.map((element) => ({
          ...element,
          __comment: 'Left post',
        })),
      },
    ],
  }
  const manifest = fixtureManifest({
    items: {
      PLAIN: { icon: { kind: 'generated', recipe: geometry } },
      ANNOTATED: { icon: { kind: 'generated', recipe: annotated } },
    },
  })
  expect(manifest.recipes).toHaveLength(1)
  expect(manifest.recipes[0]?.recipe).toEqual(geometry)
  expect(manifest.coverage.models).toBe(2)
})

const turn: NonNullable<GeometryRecipe['elements'][number]['rotation']> = { origin: [0, 0, 0], axis: 'x', angle: 45 }

it.each([
  ['an element field', { glow: true }, {}, 'elements[0].glow'],
  ['a face field', {}, { glow: true }, 'elements[0].faces.north.glow'],
  ['a rotation field', { rotation: { ...turn, glow: true } }, {}, 'elements[0].rotation.glow'],
  ['a deeply nested field', { glow: JSON.parse('['.repeat(100) + ']'.repeat(100)) }, {}, 'elements[0].glow'],
])('refuses %s the renderer does not know, naming the item, the model and the field', (_, element, face, field) => {
  const north = { texture: 'minecraft:block/stone', atlas: 'minecraft:blocks', ...face }
  const lamp: GeometryRecipe = {
    kind: 'model',
    model: 'minecraft:block/lamp',
    gui: { rotation: [0, 0, 0], translation: [0, 0, 0], scale: [1, 1, 1] },
    tints: [],
    elements: [{ from: [0, 0, 0], to: [16, 16, 16], faces: { north }, ...element }],
  }

  expect(() =>
    fixtureManifest({
      items: { LAMP: { icon: { kind: 'generated', recipe: { frame: 0, glint: false, parts: [lamp] } } } },
    }),
  ).toThrow(
    `LAMP: the model minecraft:block/lamp, or one it inherits from, has a field the renderer doesn't know: ${field}.`,
  )
})

it('rejects non-JSON identity inputs instead of silently collapsing them', () => {
  for (const input of [
    new Date('2026-10-01'),
    new Map([['a', 1]]),
    // The holes are the case under test; JSON.stringify would turn them into nulls.
    new Array(2),
    { a: undefined },
    { a: Number.NaN },
  ]) {
    expect(() => assetIdentity(input)).toThrow(/JSON/)
  }
})

const diamond: SpriteRecipe = {
  kind: 'sprite',
  model: 'minecraft:item/diamond',
  layers: [
    {
      texture: 'minecraft:item/diamond',
      atlas: 'minecraft:items',
      tint: { kind: 'fixed', color: '#abcdef' },
    },
  ],
}
const recipe: RenderingRecipe = { frame: 0, glint: false, parts: [diamond] }
const generated: IconResolution = { icon: { kind: 'generated', recipe } }

it('emits one complete mapping per item and deduplicates equivalent recipes without generating heads', () => {
  const items: Record<string, IconResolution> = {
    DIAMOND: generated,
    ENCHANTED_DIAMOND: generated,
    HEAD: {
      icon: { kind: 'head', skin: 'd'.repeat(64) },
      fallbackReason: 'Unsupported custom special model.',
    },
    MISSING: {
      icon: { kind: 'none' },
      fallbackReason: 'Missing model minecraft:item/missing.',
    },
  }
  const manifest = fixtureManifest({ items })
  expect(validateManifest(manifest, Object.keys(items))).toEqual(manifest)
  expect(manifest.recipes).toHaveLength(1)
  expect(manifest.recipes[0]?.recipe).toEqual(recipe)
  const diamond = manifest.items.find(({ id }) => id === 'DIAMOND')
  expect(diamond?.icon).toMatchObject({
    kind: 'generated',
    assetId: expect.stringMatching(/^[a-f0-9]{64}$/),
    renderKind: 'sprite',
  })
  expect(manifest.items.find(({ id }) => id === 'ENCHANTED_DIAMOND')?.icon).toEqual(diamond?.icon)
  expect(manifest.items.find(({ id }) => id === 'HEAD')).toEqual({
    id: 'HEAD',
    icon: { kind: 'head', skin: 'd'.repeat(64) },
    fallbackReason: 'Unsupported custom special model.',
  })
  expect(manifest.items.find(({ id }) => id === 'MISSING')?.icon).toEqual({
    kind: 'none',
    reason: 'Missing model minecraft:item/missing.',
    missingSource: true,
  })
  expect(manifest.coverage).toEqual({
    sprites: 2,
    models: 0,
    remoteHeads: 1,
    none: 1,
    fallbacks: 1,
    missingSources: 1,
  })
})

it('keeps identity independent of object key and item order, but invalidates every input that can change pixels', () => {
  // SHA-256 of the independently specified UTF-8 JSON {"a":1,"b":2}.
  expect(assetIdentity({ b: 2, a: 1 })).toBe('43258cff783fe7036d8a43033f830adfc60ec037382473548ac742b888292777')
  const manifest = fixtureManifest({ items: { B: generated, A: generated } })
  const original = manifest.recipes[0]?.id
  expect(original).toBeDefined()
  const { kind, ...rest } = diamond
  const reordered = { ...recipe, parts: [{ ...rest, kind }] }
  expect(
    canonicalJson(
      fixtureManifest({
        items: {
          A: { icon: { kind: 'generated', recipe: reordered } },
          B: generated,
        },
      }),
    ),
  ).toBe(canonicalJson(manifest))
  const changedSources = [
    { ...FIXTURE_SOURCES, neuRevision: 'e'.repeat(40) },
    {
      ...FIXTURE_SOURCES,
      hypixel: { ...FIXTURE_SOURCES.hypixel, sha1: 'e'.repeat(40) },
    },
    {
      ...FIXTURE_SOURCES,
      minecraft: {
        ...FIXTURE_SOURCES.minecraft,
        jarSha1: 'e'.repeat(40),
        jarUrl: 'https://piston-data.mojang.com/v1/objects/' + 'e'.repeat(40) + '/client.jar',
      },
    },
  ]
  for (const changed of changedSources) {
    expect(fixtureManifest({ items: { A: generated }, sources: changed }).recipes[0]?.id).not.toBe(original)
  }
  expect(
    fixtureManifest({
      items: { A: generated },
      renderer: { ...manifest.renderer, revision: 2 },
    }).recipes[0]?.id,
  ).not.toBe(original)
  const changedRecipe = {
    ...recipe,
    parts: [
      {
        ...diamond,
        layers: diamond.layers.map((layer) => ({
          ...layer,
          tint: { kind: 'fixed' as const, color: '#fedcba' },
        })),
      },
    ],
  }
  expect(
    fixtureManifest({
      items: { A: { icon: { kind: 'generated', recipe: changedRecipe } } },
    }).recipes[0]?.id,
  ).not.toBe(original)
  const input = {
    sources: manifest.sources,
    renderer: manifest.renderer,
    catalogue: manifest.catalogue,
    recipe,
  }
  expect(
    assetIdentity({
      ...input,
      catalogue: { ...manifest.catalogue, conditions: true },
    }),
  ).not.toBe(original)
  expect(assetIdentity({ ...input, recipe: { ...recipe, frame: 1 } })).not.toBe(original)
  expect(assetIdentity({ ...input, recipe: { ...recipe, glint: true } })).not.toBe(original)
})

it('refuses malformed identities, unsafe references, missing recipes, conflicts and misleading coverage', () => {
  const manifest = fixtureManifest({ items: { DIAMOND: generated } })
  const entry = manifest.recipes[0]
  if (!entry) {
    throw new Error('Fixture recipe is missing.')
  }
  const unsafe = structuredClone(manifest)
  const unsafePart = unsafe.recipes[0]?.recipe.parts[0]
  if (unsafePart?.kind !== 'sprite') {
    throw new Error('Fixture sprite is missing.')
  }
  unsafePart.layers[0] = {
    texture: 'minecraft:../outside',
    atlas: 'minecraft:items',
  }
  const cases = [
    { ...manifest, recipes: [{ ...entry, id: 'e'.repeat(64) }] },
    { ...manifest, recipes: [] },
    { ...manifest, recipes: [entry, entry] },
    { ...manifest, items: [...manifest.items, ...manifest.items] },
    { ...manifest, items: [] },
    { ...manifest, coverage: { ...manifest.coverage, sprites: 100 } },
    { ...manifest, catalogue: { ...manifest.catalogue, conditions: true } },
    {
      ...manifest,
      items: [
        {
          id: 'DIAMOND',
          icon: { kind: 'head', skin: 'xyz', assetId: entry.id },
        },
      ],
    },
    {
      ...manifest,
      sources: {
        ...FIXTURE_SOURCES,
        hypixel: {
          ...FIXTURE_SOURCES.hypixel,
          url: 'https://resourcepacks.hypixel.net/SkyBlock/' + FIXTURE_SOURCES.hypixel.deployId + '/98.zip',
        },
      },
    },
    unsafe,
  ]
  for (const invalid of cases) {
    expect(() => validateManifest(invalid, ['DIAMOND'])).toThrow()
  }
  expect(() =>
    createManifest(['DIAMOND', 'DIAMOND'], new Map([['DIAMOND', generated]]), FIXTURE_SOURCES, FIXTURE_UNIFONT),
  ).toThrow(/mapping/)
  expect(() => createManifest(['DIAMOND'], new Map([['OTHER', generated]]), FIXTURE_SOURCES, FIXTURE_UNIFONT)).toThrow(
    /resolution/,
  )
  expect(() => validateManifest(manifest, ['OTHER'])).toThrow(/mapping/)
})

it("refuses a renderer whose model sizes are not the icons package's MODEL_SIZES", () => {
  const manifest = fixtureManifest({ items: { DIAMOND: generated } })
  for (const modelSizes of [
    [32, 64],
    [48, 32],
    [32, 48, 64],
  ]) {
    expect(() =>
      validateManifest({
        ...manifest,
        renderer: { ...manifest.renderer, settings: { modelSizes } },
      }),
    ).toThrow('Invalid icon manifest.')
  }
})

describe('glyphs', () => {
  const glyphs: Array<FontGlyph> = [
    {
      source: 'pack',
      char: '',
      cell: {
        texture: 'hypixel_skyblock:gui/mobs',
        columns: 2,
        rows: 1,
        column: 0,
        row: 0,
      },
    },
    {
      source: 'minecraft',
      char: '❤',
      cell: {
        texture: 'minecraft:font/nonlatin_european',
        columns: 16,
        rows: 16,
        column: 4,
        row: 2,
      },
      ascent: 7,
      height: 8,
    },
    { source: 'unifont', char: '☘', bits: '3'.repeat(32) },
  ]
  const glyphIds = (pins: IconSources, unifont: UnifontRelease) =>
    fixtureManifest({ sources: pins, unifont, glyphs }).glyphs.map(({ id }) => id)

  it('names every glyph by its pins and the glyph revision', () => {
    const [pack, minecraft, unifont] = fixtureManifest({ glyphs }).glyphs
    expect(pack?.id).toBe(
      assetIdentity({
        hypixel: FIXTURE_SOURCES.hypixel,
        glyphRevision: GLYPH_REVISION,
        glyph: pack?.recipe,
      }),
    )
    expect(minecraft?.id).toBe(
      assetIdentity({
        minecraft: FIXTURE_SOURCES.minecraft,
        hypixel: FIXTURE_SOURCES.hypixel,
        glyphRevision: GLYPH_REVISION,
        glyph: minecraft?.recipe,
      }),
    )
    expect(unifont?.id).toBe(
      assetIdentity({
        unifont: FIXTURE_UNIFONT,
        glyphRevision: GLYPH_REVISION,
        glyph: unifont?.recipe,
      }),
    )
  })

  it('renames a Minecraft glyph with the Hypixel pin, and a Unifont glyph with its pin', () => {
    const [pack, minecraft, unifont] = glyphIds(FIXTURE_SOURCES, FIXTURE_UNIFONT)
    const otherPack = glyphIds(
      {
        ...FIXTURE_SOURCES,
        hypixel: { ...FIXTURE_SOURCES.hypixel, sha1: 'f'.repeat(40) },
      },
      FIXTURE_UNIFONT,
    )
    expect(otherPack[0]).not.toBe(pack)
    expect(otherPack[1]).not.toBe(minecraft)
    expect(otherPack[2]).toBe(unifont)
    const otherFont = glyphIds(FIXTURE_SOURCES, {
      ...FIXTURE_UNIFONT,
      sha1: 'f'.repeat(40),
    })
    expect(otherFont.slice(0, 2)).toEqual([pack, minecraft])
    expect(otherFont[2]).not.toBe(unifont)
  })

  it('refuses a tampered glyph id, a cell outside its grid and a duplicate character', () => {
    const manifest = fixtureManifest({ glyphs })
    const pack = manifest.glyphs[0]
    if (pack?.source !== 'pack') {
      throw new Error('Fixture glyph is missing.')
    }
    const outside = { ...pack.recipe, column: 2 }
    const cases = [
      [{ ...pack, id: 'e'.repeat(64) }],
      [
        {
          ...pack,
          recipe: outside,
          id: assetIdentity({
            hypixel: FIXTURE_SOURCES.hypixel,
            glyph: outside,
          }),
        },
      ],
      [pack, pack],
    ]
    for (const invalid of cases) {
      expect(() => validateManifest({ ...manifest, glyphs: invalid }, [])).toThrow(/glyph/)
    }
  })

  it('refuses a digit among the glyphs', () => {
    const seven: FontGlyph = {
      source: 'unifont',
      char: '7',
      bits: '3'.repeat(32),
    }
    expect(() =>
      createManifest([], new Map(), FIXTURE_SOURCES, FIXTURE_UNIFONT, {
        glyphs: [seven],
      }),
    ).toThrow(/glyph/)
  })
})
