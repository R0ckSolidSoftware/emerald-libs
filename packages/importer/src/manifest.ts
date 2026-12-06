import { createHash } from 'node:crypto';
import { Type } from 'typebox';
import type { Static } from 'typebox';
import { Value } from 'typebox/value';
import {
  DIGITS,
  HypixelReleaseSchema,
  MetaSchema,
  MODEL_SIZES,
} from '@r0cksolid/emerald-core';
import type { Meta } from '@r0cksolid/emerald-core';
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
const spritePart = Type.Object(
  {
    kind: Type.Literal('sprite'),
    model: resource,
    layers: Type.Array(
      Type.Object({ ...texture, tint: Type.Optional(tint) }, strict),
      { minItems: 1, maxItems: 4096 },
    ),
  },
  strict,
);
const modelPart = Type.Object(
  {
    kind: Type.Literal('model'),
    model: resource,
    gui,
    tints: Type.Array(tint),
    elements: Type.Array(
      Type.Object(
        {
          ...ElementSchema.properties,
          faces: Type.Partial(
            Type.Record(
              DirectionSchema,
              Type.Object({ ...FaceSchema.properties, ...texture }, strict),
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
);
const parts = { minItems: 1, maxItems: 1024 };
/** A recipe draws all sprites at their native size, or renders all models at each size. */
const recipeSchema = Type.Object(
  {
    parts: Type.Union([
      Type.Array(spritePart, parts),
      Type.Array(modelPart, parts),
    ]),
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
/**
 * Which revision of the icon renderer draws generated icons, and at which model sizes: exactly
 * core's {@link MODEL_SIZES}, in order.
 */
const RendererSchema = Type.Object(
  {
    revision: Type.Integer({ minimum: 1 }),
    settings: Type.Object(
      {
        // One literal per size, so this schema or `RENDERER` stops compiling when `MODEL_SIZES`
        // changes length.
        modelSizes: Type.Tuple([
          Type.Literal(MODEL_SIZES[0]),
          Type.Literal(MODEL_SIZES[1]),
        ]),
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
 *   Its `scale` is always 2 and tells the generator nothing new; it is kept from the
 *   recipe the first glyphs were named by, before the other sources existed.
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
 * before writing either. Its `schemaVersion` stays 1 across changes to its shape: it is
 * build-only, never packed, and always read by code from the same commit.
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
     * The digits a stack count is drawn with, as glyphs of the same font, kept apart from
     * `glyphs` because item text keeps its digits as text.
     */
    digits: Type.Array(GlyphSchema),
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

/**
 * The icon renderer in `packages/textures`, hashed into every generated icon's id.
 *
 * @remarks
 * Bump `revision` whenever a change can alter the pixels of an id that already exists: how
 * models are drawn and lit, how sprites are tinted and stacked, or how textures are
 * decoded. Their ids then change too, so no stale PNG is served under an old id.
 * Generation, the build and the export refuse a manifest whose descriptor differs from
 * this one. In the same commit as a bump, regenerate
 * the data with `pnpm items:import --recorded` and re-record the golden list with
 * `pnpm textures --record`, which refuses new pixels under a file name it already lists.
 */
export const RENDERER: Renderer = {
  revision: 1,
  settings: { modelSizes: [...MODEL_SIZES] },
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
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

/** Encodes one JSON value with bounded recursion. */
function jsonAt(value: unknown, depth: number): string {
  if (depth > 64) {
    throw new Error('Excessive JSON depth.');
  }
  if (Array.isArray(value)) {
    return (
      '[' +
      Array.from(value, (entry) => jsonAt(entry, depth + 1)).join(',') +
      ']'
    );
  }
  if (value !== null && typeof value === 'object') {
    if (
      Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null
    ) {
      throw new Error('Non-JSON object.');
    }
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
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error('Non-finite JSON number.');
  }
  const json = JSON.stringify(value);
  if (
    json === undefined ||
    !['string', 'number', 'boolean', 'object'].includes(typeof value)
  ) {
    throw new Error('Non-JSON value.');
  }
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
 * The revision of the code that draws glyphs: how the icon generator decodes, crops and
 * scales a sheet cell or bitmap, and how it trims, pads and centres the framed ones.
 *
 * @remarks
 * That code lives in `packages/textures` (`glyphs.ts`, `image-ops.ts`, `png.ts`), outside
 * anything else a glyph's identity hashes, so bump this whenever it can change the pixels
 * of a glyph that already exists. That renames every glyph, so no stale PNG is served under its old id.
 */
export const GLYPH_REVISION = 1;

/**
 * Names one glyph by what draws it: the pins its pixels come from, the
 * {@link GLYPH_REVISION} and its recipe.
 *
 * @remarks
 * Glyphs are only cropped and scaled, so the renderer descriptor is not part of their
 * identity, and neither is the NEU pin. A pack glyph names the pack. A Minecraft sheet is
 * read with the pack layered over the jar, so a pack could replace it, and its glyphs name
 * both. A Unifont glyph names the Unifont pin.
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
  const glyphRevision = GLYPH_REVISION;
  switch (glyph.source) {
    case 'pack':
      return assetIdentity({
        hypixel: sources.hypixel,
        glyphRevision,
        glyph: glyph.recipe,
      });
    case 'minecraft':
      return assetIdentity({
        minecraft: sources.minecraft,
        hypixel: sources.hypixel,
        glyphRevision,
        glyph: glyph.recipe,
      });
    case 'unifont':
      return assetIdentity({ unifont, glyphRevision, glyph: glyph.recipe });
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
  if (depth > 64) {
    throw new Error('Excessive rendering recipe depth.');
  }
  if (Array.isArray(value)) {
    return Array.from(value, (entry) =>
      withoutSourceComments(entry, depth + 1),
    );
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== '__comment')
        .map(([key, entry]) => [key, withoutSourceComments(entry, depth + 1)]),
    );
  }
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

/** Rejects a resource id that is not already fully qualified. */
function checkResource(id: string): void {
  if (resourceId(id) !== id) {
    throw new Error(`Unqualified manifest resource ${id}.`);
  }
}

/** Rejects malformed build manifests before publication. */
export function validateManifest(
  value: unknown,
  expectedItems?: readonly string[],
): IconManifest {
  if (!Value.Check(ManifestSchema, value)) {
    throw new Error('Invalid icon manifest.');
  }
  const { sources, renderer, catalogue } = value;
  if (
    sources.hypixel.url !==
      `https://resourcepacks.hypixel.net/SkyBlock/${sources.hypixel.deployId}/${sources.hypixel.packFormat}.zip` ||
    sources.minecraft.jarUrl !==
      `https://piston-data.mojang.com/v1/objects/${sources.minecraft.jarSha1}/client.jar`
  ) {
    throw new Error('Inconsistent icon manifest source pin.');
  }
  const recipes = new Map<string, IconManifest['recipes'][number]['recipe']>();
  for (const entry of value.recipes) {
    if (recipes.has(entry.id)) {
      throw new Error(`Duplicate manifest recipe ${entry.id}.`);
    }
    for (const part of entry.recipe.parts) {
      checkResource(part.model);
      if (part.kind === 'sprite') {
        part.layers.forEach((layer) => {
          checkResource(layer.texture);
          checkResource(layer.atlas);
        });
      } else {
        part.elements.forEach((element) => {
          if (
            Object.keys(element.faces).length === 0 ||
            element.from.some(
              (from, index) => from > (element.to[index] ?? from),
            )
          ) {
            throw new Error('Invalid manifest model geometry.');
          }
          Object.values(element.faces).forEach((face) => {
            if (face) {
              checkResource(face.texture);
              checkResource(face.atlas);
            }
          });
        });
      }
    }
    if (
      entry.id !==
      assetIdentity({ sources, renderer, catalogue, recipe: entry.recipe })
    ) {
      throw new Error(`Invalid manifest asset identity ${entry.id}.`);
    }
    recipes.set(entry.id, entry.recipe);
  }
  const items = new Set<string>();
  const used = new Set<string>();
  for (const item of value.items) {
    if (items.has(item.id)) {
      throw new Error(`Conflicting manifest item mapping ${item.id}.`);
    }
    items.add(item.id);
    if (
      item.fallbackReason !== undefined &&
      (item.icon.kind === 'none' || !item.fallbackReason.trim())
    ) {
      throw new Error('Invalid manifest fallback reason.');
    }
    if (item.icon.kind === 'generated') {
      const recipe = recipes.get(item.icon.assetId);
      if (!recipe) {
        throw new Error(`Missing manifest recipe for ${item.id}.`);
      }
      const kind = recipe.parts.some((part) => part.kind === 'model')
        ? 'model'
        : 'sprite';
      if (item.icon.renderKind !== kind) {
        throw new Error(`Incorrect manifest render kind for ${item.id}.`);
      }
      used.add(item.icon.assetId);
    }
  }
  if (used.size !== recipes.size) {
    throw new Error('Unreferenced manifest recipe.');
  }
  const checkGlyphs = (
    glyphs: readonly Glyph[],
    isChar: (char: string) => boolean,
  ) => {
    const chars = new Set<string>();
    for (const glyph of glyphs) {
      const { char, id } = glyph;
      if (glyph.source !== 'unifont') {
        checkResource(glyph.recipe.texture);
      }
      if (
        [...char].length !== 1 ||
        !isChar(char) ||
        chars.has(char) ||
        (glyph.source !== 'unifont' &&
          (glyph.recipe.column >= glyph.recipe.columns ||
            glyph.recipe.row >= glyph.recipe.rows)) ||
        id !== glyphIdentity(sources, value.unifont, glyph)
      ) {
        throw new Error(`Invalid manifest glyph ${id}.`);
      }
      chars.add(char);
    }
  };
  const digits = new Set<string>(DIGITS);
  checkGlyphs(value.glyphs, (char) => !digits.has(char));
  checkGlyphs(value.digits, (char) => digits.has(char));
  if (
    expectedItems &&
    (new Set(expectedItems).size !== expectedItems.length ||
      items.size !== expectedItems.length ||
      expectedItems.some((id) => !items.has(id)))
  ) {
    throw new Error('Incomplete icon manifest item mapping.');
  }
  if (
    canonicalJson(value.coverage) !== canonicalJson(coverageOf(value.items))
  ) {
    throw new Error('Incorrect icon manifest coverage.');
  }
  return value;
}

/** What {@link createManifest} builds a manifest with beside its items and pins. */
export type ManifestOptions = {
  /** The renderer that draws generated icons; {@link RENDERER} by default. */
  readonly renderer?: Renderer;
  /** The game font's glyphs, in provider order; the generator draws one PNG each. */
  readonly glyphs?: readonly FontGlyph[];
  /** The game font's digits, apart from `glyphs`; the generator draws one PNG each too. */
  readonly digits?: readonly FontGlyph[];
};

/**
 * Creates a deterministic build-only manifest with one mapping per imported item.
 *
 * @param itemIds - Every imported item.
 * @param resolutions - Each item's resolved picture.
 * @param sources - The pins the pictures come from.
 * @param unifont - The Unifont pin the `unifont` glyphs come from.
 * @param options - The renderer, glyphs and digits; see {@link ManifestOptions}.
 * @returns The validated manifest.
 */
export function createManifest(
  itemIds: readonly string[],
  resolutions: ReadonlyMap<string, IconResolution>,
  sources: IconSources,
  unifont: UnifontRelease,
  { renderer = RENDERER, glyphs = [], digits = [] }: ManifestOptions = {},
): IconManifest {
  if (new Set(itemIds).size !== itemIds.length) {
    throw new Error('Conflicting manifest item mapping.');
  }
  if (resolutions.size !== itemIds.length) {
    throw new Error('Incomplete icon resolution set.');
  }
  const recipes = new Map<string, IconManifest['recipes'][number]>();
  const entryOf = (glyph: FontGlyph) => {
    const drawing = glyphDrawing(glyph);
    return {
      ...drawing,
      char: glyph.char,
      id: glyphIdentity(sources, unifont, drawing),
    };
  };
  const items = [...itemIds].sort().map((id): IconManifest['items'][number] => {
    const result = resolutions.get(id);
    if (!result) {
      throw new Error(`Missing icon resolution for ${id}.`);
    }
    switch (result.icon.kind) {
      case 'generated': {
        const recipe = withoutSourceComments(result.icon.recipe);
        if (!Value.Check(recipeSchema, recipe)) {
          throw new Error(`Invalid rendering recipe for ${id}.`);
        }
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
    glyphs: glyphs.map(entryOf),
    digits: digits.map(entryOf),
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
  ) {
    throw new Error(
      'The icon manifest and the snapshot pin different sources.',
    );
  }
}
