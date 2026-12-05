import { Type } from 'typebox';
import type { Static } from 'typebox';
import { Value } from 'typebox/value';
import { tintOf } from './definitions.ts';
import type { LayerTint } from './definitions.ts';
import { resourceId } from './resources.ts';
import type { Resources } from './resources.ts';

const MAX_REFERENCE_DEPTH = 64;
const MAX_CATALOGUE_NODES = 1024;

export const VectorSchema = Type.Tuple([
  Type.Number(),
  Type.Number(),
  Type.Number(),
]);
const TransformSchema = Type.Object({
  rotation: Type.Optional(VectorSchema),
  translation: Type.Optional(VectorSchema),
  scale: Type.Optional(VectorSchema),
});
const TextureSchema = Type.Union([
  Type.String(),
  Type.Object({
    sprite: Type.String(),
    atlas: Type.Optional(Type.String()),
    force_translucent: Type.Optional(Type.Boolean()),
  }),
]);
const DIRECTIONS = ['north', 'south', 'east', 'west', 'up', 'down'] as const;
export const DirectionSchema = Type.Enum(DIRECTIONS);
export const FaceSchema = Type.Object({
  texture: Type.String(),
  uv: Type.Optional(
    Type.Tuple([Type.Number(), Type.Number(), Type.Number(), Type.Number()]),
  ),
  rotation: Type.Optional(
    Type.Union([
      Type.Literal(0),
      Type.Literal(90),
      Type.Literal(180),
      Type.Literal(270),
    ]),
  ),
  cullface: Type.Optional(DirectionSchema),
  tintindex: Type.Optional(Type.Integer({ minimum: -1 })),
});
export const ElementSchema = Type.Object({
  from: VectorSchema,
  to: VectorSchema,
  rotation: Type.Optional(
    Type.Object({
      origin: VectorSchema,
      axis: Type.Union([
        Type.Literal('x'),
        Type.Literal('y'),
        Type.Literal('z'),
      ]),
      angle: Type.Number({ minimum: -360, maximum: 360 }),
      rescale: Type.Optional(Type.Boolean()),
    }),
  ),
  shade: Type.Optional(Type.Boolean()),
  light_emission: Type.Optional(Type.Integer({ minimum: 0, maximum: 15 })),
  faces: Type.Partial(Type.Record(DirectionSchema, FaceSchema), {
    additionalProperties: false,
  }),
});
const ModelSchema = Type.Object({
  parent: Type.Optional(Type.String()),
  textures: Type.Optional(Type.Record(Type.String(), TextureSchema)),
  display: Type.Optional(Type.Object({ gui: Type.Optional(TransformSchema) })),
  gui_light: Type.Optional(
    Type.Union([Type.Literal('front'), Type.Literal('side')]),
  ),
  elements: Type.Optional(
    Type.Array(
      // Minecraft ignores the shade direction override in the GUI, so recipes drop it.
      Type.Object({
        ...ElementSchema.properties,
        shade_direction_override: Type.Optional(DirectionSchema),
      }),
      { maxItems: 4096 },
    ),
  ),
});
type Model = Static<typeof ModelSchema>;

/** Inventory rotation in degrees, translation in model units, and scale factors. */
export type GuiTransform = {
  rotation: [number, number, number];
  translation: [number, number, number];
  scale: [number, number, number];
};
/** A texture's physical resource and the atlas which admits its sprite. */
export type RecipeTexture = {
  texture: string;
  atlas: string;
  forceTranslucent?: boolean;
};
/** One complete sprite selected by a catalogue definition, drawn unposed and unlit. */
export type SpriteRecipe = {
  kind: 'sprite';
  model: string;
  layers: (RecipeTexture & { tint?: LayerTint })[];
};
/**
 * Actual cuboids and their resolved face textures under the model's GUI pose, always lit
 * from the side; the renderer derives omitted UVs.
 */
export type GeometryRecipe = {
  kind: 'model';
  model: string;
  elements: (Omit<Static<typeof ElementSchema>, 'faces'> & {
    faces: Partial<
      Record<
        Static<typeof DirectionSchema>,
        Static<typeof FaceSchema> & {
          atlas: string;
          forceTranslucent?: boolean;
        }
      >
    >;
  })[];
  gui: GuiTransform;
  tints: LayerTint[];
};
type ModelRecipe = SpriteRecipe | GeometryRecipe;
/**
 * The complete fixed catalogue view; animation and glint are deliberately static. Its parts
 * are all sprites, drawn at their native size, or all models, rendered at each model size.
 */
export type RenderingRecipe = {
  parts: SpriteRecipe[] | GeometryRecipe[];
  frame: 0;
  glint: false;
};

/** Narrows source JSON without accepting arrays as objects. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Supports literal resource characters and one .* wildcard without executing source regexes. */
function atlasFilter(
  pattern: unknown,
  atlas: string,
): (value: string) => boolean {
  if (pattern === undefined) {
    return () => true;
  }
  if (typeof pattern !== 'string' || pattern.length > 256) {
    throw new Error(`Unsupported atlas filter in ${atlas}.`);
  }
  const segments = pattern.split('.*');
  if (
    segments.length > 2 ||
    segments.some((segment) => !/^(?:[a-z0-9_/-]|\\[.-])*$/.test(segment))
  ) {
    throw new Error(`Unsupported atlas filter in ${atlas}.`);
  }
  const [prefix = '', suffix = ''] = segments.map((segment) =>
    segment.replaceAll(/\\([.-])/g, '$1'),
  );
  return segments.length === 1
    ? (value) => value === prefix
    : (value) =>
        value.length >= prefix.length + suffix.length &&
        value.startsWith(prefix) &&
        value.endsWith(suffix);
}

/** Resolves the atlas's supported directory/single mapping to the source PNG. */
function atlasTexture(
  sprite: string,
  atlas: string,
  resources: Resources,
): string | undefined {
  const definition = resources.json('atlases', atlas);
  if (!isRecord(definition) || !Array.isArray(definition.sources)) {
    return undefined;
  }
  const [namespace, path] = sprite.split(':');
  let texture: string | undefined;
  for (const source of definition.sources) {
    if (!isRecord(source) || typeof source.type !== 'string') {
      throw new Error(`Malformed atlas ${atlas}.`);
    }
    const type = resourceId(source.type);
    if (type === 'minecraft:directory') {
      if (
        typeof source.source !== 'string' ||
        typeof source.prefix !== 'string' ||
        !path
      ) {
        throw new Error(`Malformed atlas directory in ${atlas}.`);
      }
      if (path.startsWith(source.prefix)) {
        const candidate = resourceId(
          `${namespace}:${source.source}/${path.slice(source.prefix.length)}`,
        );
        if (resources.texture(candidate)) {
          texture = candidate;
        }
      }
    } else if (type === 'minecraft:single') {
      if (typeof source.resource !== 'string') {
        throw new Error(`Malformed atlas single in ${atlas}.`);
      }
      const candidate = resourceId(source.resource);
      const alias =
        typeof source.sprite === 'string'
          ? resourceId(source.sprite)
          : candidate;
      if (alias === sprite && resources.texture(candidate)) {
        texture = candidate;
      }
    } else if (type === 'minecraft:filter') {
      if (!isRecord(source.pattern)) {
        throw new Error(`Malformed atlas filter in ${atlas}.`);
      }
      const namespaceMatches = atlasFilter(source.pattern.namespace, atlas);
      const pathMatches = atlasFilter(source.pattern.path, atlas);
      if (
        namespace &&
        path &&
        namespaceMatches(namespace) &&
        pathMatches(path)
      ) {
        texture = undefined;
      }
    }
  }
  return texture;
}

/** Resolves aliases and preserves the atlas rather than guessing a sprite filename. */
function textureIn(
  slot: string,
  textures: NonNullable<Model['textures']>,
  resources: Resources,
  preferredAtlas: string,
): RecipeTexture {
  const seen = new Set<string>();
  let current = slot;
  let value = textures[current];
  while (typeof value === 'string' && value.startsWith('#')) {
    if (seen.has(current) || seen.size >= MAX_REFERENCE_DEPTH) {
      throw new Error(`Cyclic texture reference at #${slot}.`);
    }
    seen.add(current);
    current = value.slice(1);
    value = textures[current];
  }
  if (value === undefined) {
    throw new Error(`Missing texture slot #${current}.`);
  }
  const sprite = resourceId(typeof value === 'string' ? value : value.sprite);
  const explicitAtlas = typeof value === 'string' ? undefined : value.atlas;
  const atlases =
    explicitAtlas === undefined
      ? [
          preferredAtlas,
          preferredAtlas === 'minecraft:items'
            ? 'minecraft:blocks'
            : 'minecraft:items',
        ]
      : [resourceId(explicitAtlas)];
  for (const atlas of atlases) {
    const texture = atlasTexture(sprite, atlas, resources);
    if (texture) {
      return {
        texture,
        atlas,
        ...(typeof value !== 'string' &&
          value.force_translucent !== undefined && {
            forceTranslucent: value.force_translucent,
          }),
      };
    }
  }
  throw new Error(`Missing or unsupported atlas sprite ${sprite}.`);
}

/** Reads child-to-parent data until an ordinary root or the generated sprite builtin. */
function modelChain(
  id: string,
  resources: Resources,
): { chain: Model[]; generated: boolean } {
  const chain: Model[] = [];
  const seen = new Set<string>();
  let name = resourceId(id);
  while (name !== 'minecraft:builtin/generated') {
    if (seen.has(name) || seen.size >= MAX_REFERENCE_DEPTH) {
      throw new Error(`Cyclic or excessive model inheritance at ${name}.`);
    }
    seen.add(name);
    const model = resources.json('models', name);
    if (!Value.Check(ModelSchema, model)) {
      throw new Error(`Missing or malformed model ${name}.`);
    }
    chain.push(model);
    if (model.parent === undefined) {
      break;
    }
    name = resourceId(model.parent);
  }
  return { chain, generated: name === 'minecraft:builtin/generated' };
}

/**
 * Flattens inherited model data with nearest-child overrides into a renderable part.
 *
 * @throws Error for a part the renderer can't draw, such as a posed sprite or a front-lit
 * model, so the item falls back as for any unsupported model.
 */
function modelRecipe(
  id: string,
  tints: LayerTint[],
  resources: Resources,
): ModelRecipe {
  const { chain, generated } = modelChain(id, resources);
  const textures: NonNullable<Model['textures']> = Object.fromEntries(
    chain.toReversed().flatMap((model) => Object.entries(model.textures ?? {})),
  );
  const guiSource = chain.find((model) => model.display?.gui !== undefined)
    ?.display?.gui;
  const gui: GuiTransform = {
    rotation: guiSource?.rotation ?? [0, 0, 0],
    translation: guiSource?.translation ?? [0, 0, 0],
    scale: guiSource?.scale ?? [1, 1, 1],
  };
  const elements = chain.find(
    (model) => model.elements !== undefined,
  )?.elements;
  if (elements !== undefined) {
    if (elements.length === 0) {
      throw new Error(`Empty model geometry in ${id}.`);
    }
    if (
      chain.find((model) => model.gui_light !== undefined)?.gui_light ===
      'front'
    ) {
      throw new Error(`Unsupported front-lit model ${id}.`);
    }
    return {
      kind: 'model',
      model: resourceId(id),
      gui,
      tints,
      elements: elements.map((source) => {
        const { shade_direction_override: _, ...element } = source;
        if (
          Object.keys(element.faces).length === 0 ||
          element.from.some(
            (value, index) => value > (element.to[index] ?? value),
          )
        ) {
          throw new Error(`Malformed element geometry in ${id}.`);
        }
        const faces = Object.fromEntries(
          Object.entries(element.faces).map(([direction, face]) => {
            if (!face) {
              throw new Error(`Missing face ${direction} in ${id}.`);
            }
            const texture = face.texture.startsWith('#')
              ? textureIn(
                  face.texture.slice(1),
                  textures,
                  resources,
                  'minecraft:blocks',
                )
              : textureIn(
                  'direct',
                  { direct: face.texture },
                  resources,
                  'minecraft:blocks',
                );
            return [direction, { ...face, ...texture }];
          }),
        );
        return { ...element, faces };
      }),
    };
  }
  if (!generated) {
    throw new Error(`Unsupported model geometry ${id}.`);
  }
  const slots = Object.keys(textures)
    .filter((key) => /^layer\d+$/.test(key))
    .sort((a, b) => Number(a.slice(5)) - Number(b.slice(5)));
  if (
    slots.length === 0 ||
    slots.some((slot, index) => slot !== `layer${index}`)
  ) {
    throw new Error(`Missing sprite layer in ${id}.`);
  }
  if (
    gui.rotation.some((value) => value !== 0) ||
    gui.translation.some((value) => value !== 0) ||
    gui.scale.some((value) => value !== 1)
  ) {
    throw new Error(`Unsupported posed sprite ${id}.`);
  }
  return {
    kind: 'sprite',
    model: resourceId(id),
    layers: slots.map((slot, index) => ({
      ...textureIn(slot, textures, resources, 'minecraft:items'),
      ...(tints[index] && { tint: tints[index] }),
    })),
  };
}

/**
 * Resolves an item definition to every supported part of its fixed catalogue view.
 *
 * @throws Error for a view the renderer can't draw, including one that mixes sprite and
 * model parts.
 */
export function resolveDefinition(
  id: string,
  resources: Resources,
): RenderingRecipe {
  const definition = resources.json('items', id);
  let nodes = 0;
  const walk = (node: unknown, depth = 0): ModelRecipe[] => {
    if (++nodes > MAX_CATALOGUE_NODES || depth > MAX_REFERENCE_DEPTH) {
      throw new Error(`Excessive catalogue definition ${id}.`);
    }
    if (!isRecord(node) || typeof node.type !== 'string') {
      throw new Error(`Missing or malformed item definition ${id}.`);
    }
    switch (resourceId(node.type)) {
      case 'minecraft:model': {
        if (typeof node.model !== 'string') {
          throw new Error(`Missing model in ${id}.`);
        }
        if (node.tints !== undefined && !Array.isArray(node.tints)) {
          throw new Error(`Malformed model tints in ${id}.`);
        }
        const tints = (node.tints ?? []).map((value: unknown) => {
          const tint = tintOf(value);
          if (!tint) {
            throw new Error(`Unsupported model tint in ${id}.`);
          }
          return tint;
        });
        return [modelRecipe(node.model, tints, resources)];
      }
      case 'minecraft:condition':
        return walk(node.on_false, depth + 1);
      case 'minecraft:select':
      case 'minecraft:range_dispatch':
        if (node.fallback === undefined) {
          throw new Error(`Missing catalogue fallback in ${id}.`);
        }
        return walk(node.fallback, depth + 1);
      case 'minecraft:composite':
        if (!Array.isArray(node.models) || node.models.length === 0) {
          throw new Error(`Malformed composite in ${id}.`);
        }
        return node.models.flatMap((child: unknown) => walk(child, depth + 1));
      case 'minecraft:empty':
        return [];
      default:
        throw new Error(`Unsupported item definition ${node.type} in ${id}.`);
    }
  };
  const parts = walk(isRecord(definition) ? definition.model : undefined);
  const sprites = parts.filter((part) => part.kind === 'sprite');
  const models = parts.filter((part) => part.kind === 'model');
  if (sprites.length > 0 && models.length > 0) {
    throw new Error(`Unsupported mix of sprite and model parts in ${id}.`);
  }
  return {
    parts: models.length > 0 ? models : sprites,
    frame: 0,
    glint: false,
  };
}
