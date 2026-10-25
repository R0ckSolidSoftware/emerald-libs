import { renderModel, type VirtualHandler } from 'block-model-renderer';
import type {
  GeometryRecipe,
  SpriteRecipe,
} from '../importer/src/minecraft/recipes.ts';
import type { Resources } from '../importer/src/minecraft/resources.ts';
import { sourceImage, type PixelImage } from './pixels.ts';

/** Exposes only prepared recipe files to the backend; no raw archive extraction is needed. */
function virtualAssets(
  files: ReadonlyMap<string, Uint8Array | string>,
): VirtualHandler {
  return {
    read: (file) => files.get(file),
    list: (directory) => {
      const prefix = directory.replace(/\/$/, '') + '/';
      const children = [...files.keys()]
        .filter((file) => file.startsWith(prefix))
        .map((file) => file.slice(prefix.length).split('/')[0]);
      return [
        ...new Set(
          children.filter((name): name is string => name !== undefined),
        ),
      ];
    },
  };
}

/** Renders resolved cuboids with only their validated textures and declared atlas memberships. */
export async function renderGeometry(
  part: GeometryRecipe,
  resources: Resources,
  size: number,
  version: string,
): Promise<PixelImage> {
  const files = new Map<string, Uint8Array | string>();
  const textures: Record<
    string,
    { sprite: string; atlas: string; force_translucent?: boolean }
  > = {};
  const atlasSources = new Map<string, Set<string>>();
  const resourcePath = (kind: string, id: string, extension: string) => {
    const [namespace, path] = id.split(':');
    return `assets/${namespace}/${kind}/${path}.${extension}`;
  };
  const elements = [];
  for (const element of part.elements) {
    const faces: Record<
      string,
      NonNullable<GeometryRecipe['elements'][number]['faces']['north']>
    > = {};
    for (const [direction, face] of Object.entries(element.faces)) {
      if (!face) continue;
      const file = resourcePath('textures', face.texture, 'png');
      if (!files.has(file)) {
        const bytes = resources.texture(face.texture);
        if (!bytes) throw new Error(`Missing texture ${face.texture}.`);
        // The native image loader treats a plain Uint8Array as a filename; give it a Buffer.
        files.set(
          file,
          Buffer.from(
            (await sourceImage(bytes, resources.animation?.(face.texture)))
              .bytes,
          ),
        );
      }
      const slot = `face${elements.length}_${direction}`;
      textures[slot] = {
        sprite: face.texture,
        atlas: face.atlas,
        ...(face.forceTranslucent === undefined
          ? {}
          : { force_translucent: face.forceTranslucent }),
      };
      const members = atlasSources.get(face.atlas) ?? new Set<string>();
      members.add(face.texture);
      atlasSources.set(face.atlas, members);
      faces[direction] = { ...face, texture: `#${slot}` };
    }
    elements.push({ ...element, faces });
  }
  for (const [atlas, members] of atlasSources)
    files.set(
      resourcePath('atlases', atlas, 'json'),
      JSON.stringify({
        sources: [...members].map((resource) => ({
          type: 'minecraft:single',
          resource,
        })),
      }),
    );
  const bytes = await renderModel({
    assets: virtualAssets(files),
    model: {
      elements,
      textures,
      display: { gui: part.gui },
      gui_light: part.lighting,
      ambientocclusion: part.ambientOcclusion,
      tints: part.tints.map((tint) =>
        tint.kind === 'fixed' ? tint.color : '#ffffff',
      ),
    },
    display: 'gui',
    lighting: 'item',
    version,
    animated: false,
    format: 'png',
    width: size,
    height: size,
  });
  return { bytes, width: size, height: size };
}

/** Applies an authored sprite pose to one already-composited layer, avoiding coplanar layer loss. */
export async function renderSprite(
  part: SpriteRecipe,
  image: PixelImage,
  size: number,
  version: string,
): Promise<PixelImage> {
  const files = new Map<string, Uint8Array | string>([
    ['assets/emerald_icons/textures/composited.png', Buffer.from(image.bytes)],
    [
      'assets/minecraft/atlases/items.json',
      JSON.stringify({
        sources: [
          { type: 'minecraft:single', resource: 'emerald_icons:composited' },
        ],
      }),
    ],
  ]);
  const bytes = await renderModel({
    assets: virtualAssets(files),
    model: {
      parent: 'builtin/generated',
      textures: { layer0: 'emerald_icons:composited' },
      display: { gui: part.gui },
      gui_light: part.lighting,
    },
    display: 'gui',
    lighting: 'item',
    version,
    animated: false,
    format: 'png',
    width: size,
    height: size,
  });
  return { bytes, width: size, height: size };
}
