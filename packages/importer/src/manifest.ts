import { createHash } from 'node:crypto';
import { Type, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { HypixelReleaseSchema, MetaSchema, type Meta } from '@emerald/core';
import {
  DirectionSchema,
  ElementSchema,
  FaceSchema,
  VectorSchema,
} from './minecraft/recipes.ts';
import { resourceId } from './minecraft/resources.ts';
import type { FontGlyph } from './minecraft/glyphs.ts';
import type { UnifontRelease } from './minecraft/unifont.ts';
import type { IconResolution } from './icons.ts';

const strict = { additionalProperties: false };
const sha256 = Type.String({ pattern: '^[0-9a-f]{64}$' });
const resource = Type.String({ minLength: 1, maxLength: 512 });
const tint = Type.Object(
  {
    kind: Type.Literal('fixed'),
    color: Type.String({ pattern: '^#[0-9a-f]{6}$' }),
  },
  strict,
);
const gui = Type.Object(
  { rotation: VectorSchema, translation: VectorSchema, scale: VectorSchema },
  strict,
);
const texture = {
  texture: resource,
  atlas: resource,
  forceTranslucent: Type.Optional(Type.Boolean()),
};
const part = {
  model: resource,
  gui,
  lighting: Type.Union([Type.Literal('front'), Type.Literal('side')]),
};
const recipeSchema = Type.Object(
  {
    parts: Type.Array(
      Type.Union([
        Type.Object(
          {
            ...part,
            kind: Type.Literal('sprite'),
            layers: Type.Array(
              Type.Object({ ...texture, tint: Type.Optional(tint) }, strict),
              { minItems: 1, maxItems: 4096 },
            ),
          },
          strict,
        ),
        Type.Object(
          {
            ...part,
            kind: Type.Literal('model'),
            ambientOcclusion: Type.Boolean(),
            tints: Type.Array(tint),
            elements: Type.Array(
              Type.Object(
                {
                  ...ElementSchema.properties,
                  faces: Type.Partial(
                    Type.Record(
                      DirectionSchema,
                      Type.Object(
                        { ...FaceSchema.properties, ...texture },
                        strict,
                      ),
                    ),
                    strict,
                  ),
                },
                strict,
              ),
              { minItems: 1, maxItems: 4096 },
            ),
          },
          strict,
        ),
      ]),
      { minItems: 1, maxItems: 1024 },
    ),
    frame: Type.Literal(0),
    glint: Type.Literal(false),
  },
  strict,
);

const SourcesSchema = Type.Object(
  {
    neuRevision: Type.String({ minLength: 1 }),
    minecraft: MetaSchema.properties.minecraft,
    hypixel: HypixelReleaseSchema,
  },
  strict,
);
const RendererSchema = Type.Object(
  {
    name: Type.Literal('block-model-renderer'),
    version: Type.String({ minLength: 1 }),
    integrity: Type.String({ minLength: 1 }),
    dependencyLockSha256: sha256,
    imageSha256: sha256,
    nodeVersion: Type.String({ minLength: 1 }),
    sharpVersion: Type.String({ minLength: 1 }),
    settings: Type.Object(
      {
        modelSizes: Type.Array(Type.Integer({ minimum: 1, maximum: 512 }), {
          minItems: 1,
          maxItems: 8,
          uniqueItems: true,
        }),
        spriteMode: Type.Literal('native'),
        display: Type.Literal('gui'),
        lighting: Type.Literal('item'),
        animated: Type.Literal(false),
        format: Type.Literal('png'),
        background: Type.Literal('transparent'),
        softwareGL: Type.Boolean(),
        composition: Type.String({ minLength: 1 }),
      },
      strict,
    ),
  },
  strict,
);
const CatalogueSchema = Type.Object(
  {
    revision: Type.Integer({ minimum: 1 }),
    conditions: Type.Literal(false),
    selectors: Type.Literal('fallback'),
    ranges: Type.Literal('fallback'),
    frame: Type.Literal(0),
    glint: Type.Literal(false),
  },
  strict,
);
const MappingSchema = Type.Object(
  {
    id: Type.String({ minLength: 1 }),
    icon: Type.Union([
      Type.Object(
        {
          kind: Type.Literal('generated'),
          assetId: sha256,
          renderKind: Type.Union([
            Type.Literal('sprite'),
            Type.Literal('model'),
          ]),
        },
        strict,
      ),
      Type.Object(
        {
          kind: Type.Literal('head'),
          skin: Type.String({ pattern: '^[0-9a-f]{1,64}$' }),
        },
        strict,
      ),
      Type.Object(
        {
          kind: Type.Literal('none'),
          reason: Type.String({ minLength: 1 }),
          missingSource: Type.Boolean(),
        },
        strict,
      ),
    ]),
    fallbackReason: Type.Optional(Type.String({ minLength: 1 })),
  },
  strict,
);
const cells = Type.Integer({ minimum: 1, maximum: 256 });
const cell = Type.Integer({ minimum: 0, maximum: 255 });
/** Where a glyph sits on its font sheet: the sheet, its grid, and the cell. */
const sheetCell = {
  texture: resource,
  columns: cells,
  rows: cells,
  column: cell,
  row: cell,
};
/** What every glyph entry holds besides its source and recipe: the character and its asset id. */
const glyphEntry = {
  char: Type.String({ minLength: 1, maxLength: 2 }),
  id: sha256,
};
/**
 * One character of the game's font, its glyph's asset id, and the recipe the generator
 * draws it by, by the `source` that draws it in game.
 *
 * @remarks
 * - `pack`: a cell of a pack sheet, doubled by nearest neighbour, as the first glyphs were.
 *   Its `scale` is always 2 and tells the generator nothing new, but pack glyphs were named
 *   by a recipe that held it before the other sources existed, so it stays and their ids
 *   stay unchanged.
 * - `minecraft`: a cell of one of Minecraft's sheets, placed on the line by its provider's
 *   ascent and height. Its scale follows from those and the cell's pixel size, so it is
 *   not recorded.
 * - `unifont`: a Unifont bitmap, in its upper-case hex, drawn at a fixed scale.
 */
const GlyphSchema = Type.Union([
  Type.Object(
    {
      source: Type.Literal('pack'),
      ...glyphEntry,
      recipe: Type.Object({ ...sheetCell, scale: Type.Literal(2) }, strict),
    },
    strict,
  ),
  Type.Object(
    {
      source: Type.Literal('minecraft'),
      ...glyphEntry,
      recipe: Type.Object(
        {
          ...sheetCell,
          ascent: Type.Integer({ minimum: -256, maximum: 256 }),
          height: cells,
        },
        strict,
      ),
    },
    strict,
  ),
  Type.Object(
    {
      source: Type.Literal('unifont'),
      ...glyphEntry,
      recipe: Type.Object(
        { bits: Type.String({ pattern: '^(?:[0-9A-F]{32}){1,4}$' }) },
        strict,
      ),
    },
    strict,
  ),
]);
type Glyph = Static<typeof GlyphSchema>;
const CountSchema = Type.Integer({ minimum: 0 });
const CoverageSchema = Type.Object(
  {
    sprites: CountSchema,
    models: CountSchema,
    remoteHeads: CountSchema,
    none: CountSchema,
    fallbacks: CountSchema,
    missingSources: CountSchema,
  },
  strict,
);
/**
 * The build manifest: everything needed to draw each generated icon and glyph.
 *
 * @remarks
 * The texture export reads it alone, never the snapshot. The import checks the two agree
 * before writing either.
 */
const ManifestSchema = Type.Object(
  {
    schemaVersion: Type.Literal(1),
    sources: SourcesSchema,
    renderer: RendererSchema,
    catalogue: CatalogueSchema,
    recipes: Type.Array(
      Type.Object({ id: sha256, recipe: recipeSchema }, strict),
    ),
    items: Type.Array(MappingSchema),
    glyphs: Type.Array(GlyphSchema),
    /**
     * The Unifont the `unifont` glyphs come from.
     *
     * @remarks
     * It sits beside `sources` rather than inside it because `sources` is part of every
     * generated icon's identity: a pin added there would rename every icon, though no icon
     * is drawn from Unifont.
     */
    unifont: MetaSchema.properties.unifont,
    coverage: CoverageSchema,
  },
  strict,
);
export type IconManifest = Static<typeof ManifestSchema>;
export type IconSources = Static<typeof SourcesSchema>;
export type Renderer = Static<typeof RendererSchema>;

/** The manifest's file in the data directory, written by the import beside the snapshot. */
export const ICON_MANIFEST_FILE = 'icon-manifest.json';

/** One qualified artifact; Docker stores expose either member of this pair as the image id. */
export const QUALIFIED_RENDERER_IMAGE = {
  configurationSha256:
    'dd154cb0df514f9479c504aa9597d2044746fcefe42b295ca590d091bc8d7ec4',
  manifestSha256:
    '629ad7562eeb82360e9df8188bcc0461f6b4f62ab1b1fad6f1073a910cfdd27d',
} as const;

/** Fingerprint of the qualified environment; imageSha256 is its portable image configuration digest. */
export const QUALIFIED_RENDERER: Renderer = {
  name: 'block-model-renderer',
  version: '2.20.0',
  integrity:
    'sha512-UuYiRedK8rBh1LxFDh5jMg12iyrYiXAXzXYC44k7e5qUC+EpHfFvQj+jXkeJr5QMALeFsCmH4ZwN40A3EPqppw==',
  dependencyLockSha256:
    'bc7bfc9287636fa4374274f7722dcfe4d4c9aa6da02f73a519f099a4897e6e33',
  imageSha256: QUALIFIED_RENDERER_IMAGE.configurationSha256,
  nodeVersion: '24.8.0',
  sharpVersion: '0.35.5',
  settings: {
    modelSizes: [32, 48],
    spriteMode: 'native',
    display: 'gui',
    lighting: 'item',
    animated: false,
    format: 'png',
    background: 'transparent',
    softwareGL: true,
    composition: 'tint-rgb-source-over-v1',
  },
};
const CATALOGUE: Static<typeof CatalogueSchema> = {
  revision: 1,
  conditions: false,
  selectors: 'fallback',
  ranges: 'fallback',
  frame: 0,
  glint: false,
};

/** Orders identifiers and JSON keys without depending on the machine's locale. */
function compareText(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Encodes one JSON value with bounded recursion. */
function jsonAt(value: unknown, depth: number): string {
  if (depth > 64) throw new Error('Excessive JSON depth.');
  if (Array.isArray(value))
    return (
      '[' +
      Array.from(value, (entry) => jsonAt(entry, depth + 1)).join(',') +
      ']'
    );
  if (value !== null && typeof value === 'object') {
    if (
      Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null
    )
      throw new Error('Non-JSON object.');
    return (
      '{' +
      Object.entries(value)
        .sort(([a], [b]) => compareText(a, b))
        .map(
          ([key, entry]) =>
            JSON.stringify(key) + ':' + jsonAt(entry, depth + 1),
        )
        .join(',') +
      '}'
    );
  }
  if (typeof value === 'number' && !Number.isFinite(value))
    throw new Error('Non-finite JSON number.');
  const json = JSON.stringify(value);
  if (
    json === undefined ||
    !['string', 'number', 'boolean', 'object'].includes(typeof value)
  )
    throw new Error('Non-JSON value.');
  return json;
}

/** Serializes finite JSON with stable object keys while retaining meaningful array order. */
export function canonicalJson(value: unknown): string {
  return jsonAt(value, 0);
}

/** Content identity of a complete render input; item ids and import timestamps are excluded. */
export function assetIdentity(input: unknown): string {
  return createHash('sha256').update(canonicalJson(input)).digest('hex');
}

/**
 * The revision of the rules that frame `minecraft` and `unifont` glyphs: how the icon
 * generator trims, pads and scales them, and the line it centres them on.
 *
 * @remarks
 * Those rules live in `packages/textures/glyphs.ts`, outside anything a glyph's identity
 * hashes, so bump this whenever trimming, padding, scale or centre-line rules change. That
 * renames every framed glyph, so no stale PNG is served under its old id. Pack glyphs are
 * drawn as whole cells, so their identity leaves it out and stays unchanged.
 */
export const GLYPH_FRAME_REVISION = 1;

/**
 * Names one glyph by what draws it: the pins its pixels come from and its recipe.
 *
 * @remarks
 * Glyphs are cropped and scaled outside the qualified renderer, so its fingerprint is not
 * part of their identity, and neither is the NEU pin. A pack glyph names only the pack, as
 * it always has. A Minecraft sheet is read with the pack layered over the jar, so a pack
 * could replace it, and its glyphs name both. A Unifont glyph names the Unifont pin. Both
 * also name the {@link GLYPH_FRAME_REVISION}.
 *
 * @param sources - The manifest's pins.
 * @param unifont - The manifest's Unifont pin.
 * @param glyph - The glyph's source and recipe.
 * @returns The lowercase SHA-256 that names its `-glyph.png` file.
 */
function glyphIdentity(
  sources: IconSources,
  unifont: UnifontRelease,
  glyph: GlyphDrawing,
): string {
  const frameRevision = GLYPH_FRAME_REVISION;
  switch (glyph.source) {
    case 'pack':
      return assetIdentity({ hypixel: sources.hypixel, glyph: glyph.recipe });
    case 'minecraft':
      return assetIdentity({
        minecraft: sources.minecraft,
        hypixel: sources.hypixel,
        frameRevision,
        glyph: glyph.recipe,
      });
    case 'unifont':
      return assetIdentity({ unifont, frameRevision, glyph: glyph.recipe });
  }
}

/** Keeps the `source` and `recipe` of each member of the glyph union. */
type DrawingOf<Entry> = Entry extends Glyph
  ? Pick<Entry, 'source' | 'recipe'>
  : never;
/** How a glyph is drawn: its source, and the recipe the generator follows for it. */
type GlyphDrawing = DrawingOf<Glyph>;

/**
 * Says how the generator draws a glyph.
 *
 * @param glyph - A glyph of the game's font.
 * @returns Its source and recipe.
 */
function glyphDrawing(glyph: FontGlyph): GlyphDrawing {
  switch (glyph.source) {
    case 'pack':
      return { source: 'pack', recipe: { ...glyph.cell, scale: 2 } };
    case 'minecraft':
      return {
        source: 'minecraft',
        recipe: { ...glyph.cell, ascent: glyph.ascent, height: glyph.height },
      };
    case 'unifont':
      return { source: 'unifont', recipe: { bits: glyph.bits } };
  }
}

/** Removes Mojang's non-rendering source annotations before validating resolved recipes. */
function withoutSourceComments(value: unknown, depth = 0): unknown {
  if (depth > 64) throw new Error('Excessive rendering recipe depth.');
  if (Array.isArray(value))
    return Array.from(value, (entry) =>
      withoutSourceComments(entry, depth + 1),
    );
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== '__comment')
        .map(([key, entry]) => [key, withoutSourceComments(entry, depth + 1)]),
    );
  return value;
}

/** Counts displayed recipe categories and separates supported fallbacks from missing sources. */
function coverageOf(items: IconManifest['items']): IconManifest['coverage'] {
  return {
    sprites: items.filter(
      ({ icon }) => icon.kind === 'generated' && icon.renderKind === 'sprite',
    ).length,
    models: items.filter(
      ({ icon }) => icon.kind === 'generated' && icon.renderKind === 'model',
    ).length,
    remoteHeads: items.filter(({ icon }) => icon.kind === 'head').length,
    none: items.filter(({ icon }) => icon.kind === 'none').length,
    fallbacks: items.filter(
      ({ fallbackReason }) => fallbackReason !== undefined,
    ).length,
    missingSources: items.filter(
      ({ icon }) => icon.kind === 'none' && icon.missingSource,
    ).length,
  };
}

/** Rejects malformed build manifests before publication. */
export function validateManifest(
  value: unknown,
  expectedItems?: readonly string[],
): IconManifest {
  if (!Value.Check(ManifestSchema, value))
    throw new Error('Invalid icon manifest.');
  const { sources, renderer, catalogue } = value;
  if (
    sources.hypixel.url !==
      `https://resourcepacks.hypixel.net/SkyBlock/${sources.hypixel.deployId}/${sources.hypixel.packFormat}.zip` ||
    sources.minecraft.jarUrl !==
      `https://piston-data.mojang.com/v1/objects/${sources.minecraft.jarSha1}/client.jar`
  )
    throw new Error('Inconsistent icon manifest source pin.');
  const recipes = new Map<string, IconManifest['recipes'][number]['recipe']>();
  const checkResource = (id: string) => {
    if (resourceId(id) !== id)
      throw new Error(`Unqualified manifest resource ${id}.`);
  };
  for (const entry of value.recipes) {
    if (recipes.has(entry.id))
      throw new Error(`Duplicate manifest recipe ${entry.id}.`);
    for (const part of entry.recipe.parts) {
      checkResource(part.model);
      if (part.kind === 'sprite')
        part.layers.forEach((layer) => {
          checkResource(layer.texture);
          checkResource(layer.atlas);
        });
      else
        part.elements.forEach((element) => {
          if (
            Object.keys(element.faces).length === 0 ||
            element.from.some(
              (from, index) => from > (element.to[index] ?? from),
            )
          )
            throw new Error('Invalid manifest model geometry.');
          Object.values(element.faces).forEach((face) => {
            if (face) {
              checkResource(face.texture);
              checkResource(face.atlas);
            }
          });
        });
    }
    if (
      entry.id !==
      assetIdentity({ sources, renderer, catalogue, recipe: entry.recipe })
    )
      throw new Error(`Invalid manifest asset identity ${entry.id}.`);
    recipes.set(entry.id, entry.recipe);
  }
  const items = new Set<string>();
  const used = new Set<string>();
  for (const item of value.items) {
    if (items.has(item.id))
      throw new Error(`Conflicting manifest item mapping ${item.id}.`);
    items.add(item.id);
    if (
      item.fallbackReason !== undefined &&
      (item.icon.kind === 'none' || !item.fallbackReason.trim())
    )
      throw new Error('Invalid manifest fallback reason.');
    if (item.icon.kind === 'generated') {
      const recipe = recipes.get(item.icon.assetId);
      if (!recipe) throw new Error(`Missing manifest recipe for ${item.id}.`);
      const kind = recipe.parts.some((part) => part.kind === 'model')
        ? 'model'
        : 'sprite';
      if (item.icon.renderKind !== kind)
        throw new Error(`Incorrect manifest render kind for ${item.id}.`);
      used.add(item.icon.assetId);
    }
  }
  if (used.size !== recipes.size)
    throw new Error('Unreferenced manifest recipe.');
  const chars = new Set<string>();
  for (const glyph of value.glyphs) {
    const { char, id } = glyph;
    if (glyph.source !== 'unifont') checkResource(glyph.recipe.texture);
    if (
      [...char].length !== 1 ||
      chars.has(char) ||
      (glyph.source !== 'unifont' &&
        (glyph.recipe.column >= glyph.recipe.columns ||
          glyph.recipe.row >= glyph.recipe.rows)) ||
      id !== glyphIdentity(sources, value.unifont, glyph)
    )
      throw new Error(`Invalid manifest glyph ${id}.`);
    chars.add(char);
  }
  if (
    expectedItems &&
    (new Set(expectedItems).size !== expectedItems.length ||
      items.size !== expectedItems.length ||
      expectedItems.some((id) => !items.has(id)))
  )
    throw new Error('Incomplete icon manifest item mapping.');
  if (canonicalJson(value.coverage) !== canonicalJson(coverageOf(value.items)))
    throw new Error('Incorrect icon manifest coverage.');
  return value;
}

/**
 * Creates a deterministic build-only manifest with one mapping per imported item.
 *
 * @param itemIds - Every imported item.
 * @param resolutions - Each item's resolved picture.
 * @param sources - The pins the pictures come from.
 * @param unifont - The Unifont pin the `unifont` glyphs come from.
 * @param renderer - The qualified renderer that draws models.
 * @param glyphs - The game font's glyphs, in provider order; the generator draws one PNG each.
 * @returns The validated manifest.
 */
export function createManifest(
  itemIds: readonly string[],
  resolutions: ReadonlyMap<string, IconResolution>,
  sources: IconSources,
  unifont: UnifontRelease,
  renderer: Renderer = QUALIFIED_RENDERER,
  glyphs: readonly FontGlyph[] = [],
): IconManifest {
  if (new Set(itemIds).size !== itemIds.length)
    throw new Error('Conflicting manifest item mapping.');
  if (resolutions.size !== itemIds.length)
    throw new Error('Incomplete icon resolution set.');
  const recipes = new Map<string, IconManifest['recipes'][number]>();
  const items = [...itemIds].sort().map((id): IconManifest['items'][number] => {
    const result = resolutions.get(id);
    if (!result) throw new Error(`Missing icon resolution for ${id}.`);
    switch (result.icon.kind) {
      case 'generated': {
        const recipe = withoutSourceComments(result.icon.recipe);
        if (!Value.Check(recipeSchema, recipe))
          throw new Error(`Invalid rendering recipe for ${id}.`);
        const assetId = assetIdentity({
          sources,
          renderer,
          catalogue: CATALOGUE,
          recipe,
        });
        recipes.set(assetId, { id: assetId, recipe });
        return {
          id,
          icon: {
            kind: 'generated',
            assetId,
            renderKind: recipe.parts.some((part) => part.kind === 'model')
              ? 'model'
              : 'sprite',
          },
          ...(result.fallbackReason && {
            fallbackReason: result.fallbackReason,
          }),
        };
      }
      case 'head':
        return {
          id,
          icon: result.icon,
          ...(result.fallbackReason && {
            fallbackReason: result.fallbackReason,
          }),
        };
      case 'none':
        return {
          id,
          icon: {
            kind: 'none',
            reason:
              result.fallbackReason ?? 'Catalogue definition has no picture.',
            missingSource: result.fallbackReason !== undefined,
          },
        };
    }
  });
  const manifest = {
    schemaVersion: 1,
    sources,
    renderer,
    catalogue: CATALOGUE,
    recipes: [...recipes.values()].sort((a, b) => compareText(a.id, b.id)),
    items,
    glyphs: glyphs.map((glyph) => {
      const drawing = glyphDrawing(glyph);
      return {
        ...drawing,
        char: glyph.char,
        id: glyphIdentity(sources, unifont, drawing),
      };
    }),
    unifont,
    coverage: coverageOf(items),
  };
  return validateManifest(JSON.parse(canonicalJson(manifest)), itemIds);
}

/**
 * Checks that a manifest was built from the pins a snapshot's meta records.
 *
 * @param manifest - The validated manifest.
 * @param meta - The snapshot's meta.
 * @throws Error when its source pins or its Unifont pin differ from the meta's.
 */
export function checkManifestPins(
  manifest: IconManifest,
  meta: Pick<Meta, 'neuRevision' | 'minecraft' | 'hypixel' | 'unifont'>,
): void {
  const { neuRevision, minecraft, hypixel, unifont } = meta;
  if (
    canonicalJson({ sources: manifest.sources, unifont: manifest.unifont }) !==
    canonicalJson({ sources: { neuRevision, minecraft, hypixel }, unifont })
  )
    throw new Error(
      'The icon manifest and the snapshot pin different sources.',
    );
}
