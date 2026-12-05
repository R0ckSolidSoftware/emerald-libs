import type { GeometryRecipe } from '../importer/src/minecraft/recipes.ts';
import type { Frames } from './image-ops.ts';
import type { DecodedImage } from './png.ts';

// Any change to the pixels this draws must bump `RENDERER.revision` in
// `packages/importer/src/manifest.ts`, so that changed icons get new ids.
//
// Typed-array and tuple reads in the pixel loops use `!` where the loop bounds keep the index in
// range; `noUncheckedIndexedAccess` cannot see that.

type Element = GeometryRecipe['elements'][number];
type Face = NonNullable<Element['faces']['north']>;
type Direction = keyof Element['faces'];
type Vec3 = readonly [number, number, number];
/** A 3 × 3 matrix, row by row. */
type Mat3 = readonly [Vec3, Vec3, Vec3];
/** The part's GUI transform, with its rotation as a matrix. */
type Display = { rotation: Mat3; translation: Vec3; scale: Vec3 };

/** Directions in Minecraft's `Direction` order, which is the order faces are baked and drawn. */
const DIRECTIONS = ['down', 'up', 'north', 'south', 'west', 'east'] as const;

/**
 * Each face's outward normal and its top-left, top-right and bottom-left corners as seen from
 * outside, picking the element's `from` (0) or `to` (1) on each axis.
 */
const FACES: Record<Direction, { normal: Vec3; corners: [Vec3, Vec3, Vec3] }> =
  {
    down: {
      normal: [0, -1, 0],
      corners: [
        [0, 0, 1],
        [1, 0, 1],
        [0, 0, 0],
      ],
    },
    up: {
      normal: [0, 1, 0],
      corners: [
        [0, 1, 0],
        [1, 1, 0],
        [0, 1, 1],
      ],
    },
    north: {
      normal: [0, 0, -1],
      corners: [
        [1, 1, 0],
        [0, 1, 0],
        [1, 0, 0],
      ],
    },
    south: {
      normal: [0, 0, 1],
      corners: [
        [0, 1, 1],
        [1, 1, 1],
        [0, 0, 1],
      ],
    },
    west: {
      normal: [-1, 0, 0],
      corners: [
        [0, 1, 0],
        [0, 1, 1],
        [0, 0, 0],
      ],
    },
    east: {
      normal: [1, 0, 0],
      corners: [
        [1, 1, 1],
        [1, 1, 0],
        [1, 0, 1],
      ],
    },
  };

// Minecraft 26.3's inventory lights for `gui_light: side`, in a y-up view space with the camera on
// +z. `com/mojang/blaze3d/platform/Lighting.class` normalises DIFFUSE_LIGHT_0 = (0.2, 1, -0.7) and
// DIFFUSE_LIGHT_1 = (-0.2, 1, 0.7) in `<clinit>`, and `<init>` fills the ITEMS_3D slot with them
// under scaling(1, -1, 1).rotateYXZ(1.0821041, 3.2375858, 0).rotateYXZ(-0.3926991, 2.3561945, 0).
// `net/minecraft/client/gui/render/GuiItemAtlas.class` uses ITEMS_3D for side-lit models, and its
// pose's y flip cancels the scaling's. So each light is Ry(1.0821041)·Rx(3.2375858)·
// Ry(-0.3926991)·Rx(2.3561945)·D, evaluated in doubles from those float angles.
const LIGHTS: readonly Vec3[] = [
  [-0.9334392930011186, 0.2626947022997319, -0.2443001835145166],
  [-0.1035713798329711, 0.9766068375811747, 0.18844642227750308],
];
// MINECRAFT_LIGHT_POWER and MINECRAFT_AMBIENT_LIGHT in the jar's
// `assets/minecraft/shaders/include/light.glsl`.
const LIGHT_POWER = 0.6;
const AMBIENT_LIGHT = 0.4;
// ALPHA_CUTOUT for the item pipelines in `net/minecraft/client/renderer/RenderPipelines.class`;
// the jar's `assets/minecraft/shaders/core/item.fsh` discards texels whose alpha is below it.
const ALPHA_CUTOUT = 0.1;
/** How far behind the nearest depth a fragment may be and still pass, so later coplanar faces win. */
const DEPTH_TOLERANCE = 1e-9;
/** Below any real gap between two axes' dot products, above the rounding noise in one. */
const TIE = 1e-9;
const IDENTITY: Mat3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

/** A face projected to the image: a parallelogram with affine depth and UVs. */
type Quad = {
  /** Top-left corner as (x, y, depth), x right and y down in pixels, depth growing nearer. */
  origin: Vec3;
  /** From the top-left corner to the top-right one. */
  across: Vec3;
  /** From the top-left corner to the bottom-left one. */
  down: Vec3;
  /** UVs at the top-left, top-right and bottom-left corners. */
  uv: [[number, number], [number, number], [number, number]];
  texture: DecodedImage;
  /** Light and tint, multiplied into the texel's colour. */
  colour: Vec3;
  /** Drawn after the opaque faces, blended and without writing depth. */
  translucent: boolean;
};

/**
 * Sine and cosine of an angle in degrees, exact at multiples of 90°. It folds the angle into
 * [0°, 45°] and evaluates a fixed polynomial with + − × ÷ only, so every platform computes the
 * same bits; `Math.sin` and `Math.cos` differ on Linux arm64.
 */
export function sinCos(degrees: number): [sin: number, cos: number] {
  const turn = ((degrees % 360) + 360) % 360;
  const quadrant = Math.floor(turn / 90);
  const within = turn - 90 * quadrant;
  let [s, c] = octant(Math.min(within, 90 - within));
  // sin(90° − a) = cos a.
  if (within > 45) {
    [s, c] = [c, s];
  }
  // `0 - v` rather than `-v`, so an exact zero stays +0.
  switch (quadrant) {
    case 0:
      return [s, c];
    case 1:
      return [c, 0 - s];
    case 2:
      return [0 - s, 0 - c];
    default:
      return [0 - c, s];
  }
}

/** Sine and cosine of 0° to 45° from their Taylor series in Horner form, within an ulp. */
function octant(degrees: number): [sin: number, cos: number] {
  const x = degrees * (Math.PI / 180);
  const x2 = x * x;
  let sin = 1;
  for (let n = 16; n >= 2; n -= 2) {
    sin = 1 - (x2 / (n * (n + 1))) * sin;
  }
  let cos = 1;
  for (let n = 17; n >= 1; n -= 2) {
    cos = 1 - (x2 / (n * (n + 1))) * cos;
  }
  return [x * sin, cos];
}

/** The rotation by `degrees` about one axis, counter-clockwise looking down the axis. */
function rotation(axis: 'x' | 'y' | 'z', degrees: number): Mat3 {
  const [s, c] = sinCos(degrees);
  switch (axis) {
    case 'x':
      return [
        [1, 0, 0],
        [0, c, -s],
        [0, s, c],
      ];
    case 'y':
      return [
        [c, 0, s],
        [0, 1, 0],
        [-s, 0, c],
      ];
    case 'z':
      return [
        [c, -s, 0],
        [s, c, 0],
        [0, 0, 1],
      ];
  }
}

/** The matrix times a column vector. */
function apply(m: Mat3, v: Vec3): Vec3 {
  return [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
}

/** The matrix product a·b, which applies b first. */
function multiply(a: Mat3, b: Mat3): Mat3 {
  const columns: Mat3 = [
    [b[0][0], b[1][0], b[2][0]],
    [b[0][1], b[1][1], b[2][1]],
    [b[0][2], b[1][2], b[2][2]],
  ];
  return [apply(columns, a[0]), apply(columns, a[1]), apply(columns, a[2])];
}

/** The dot product. */
function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** Adds component by component. */
function plus(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

/** Subtracts component by component. */
function minus(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

/** Multiplies component by component. */
function times(a: Vec3, b: Vec3): Vec3 {
  return [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
}

/** Minecraft's UVs for a face that declares none (`FaceBakery.defaultFaceUV`). */
function defaultUv(
  direction: Direction,
  from: Vec3,
  to: Vec3,
): [number, number, number, number] {
  switch (direction) {
    case 'down':
      return [from[0], 16 - to[2], to[0], 16 - from[2]];
    case 'up':
      return [from[0], from[2], to[0], to[2]];
    case 'north':
      return [16 - to[0], 16 - to[1], 16 - from[0], 16 - from[1]];
    case 'south':
      return [from[0], 16 - to[1], to[0], 16 - from[1]];
    case 'west':
      return [from[2], 16 - to[1], to[2], 16 - from[1]];
    case 'east':
      return [16 - to[2], 16 - to[1], 16 - from[2], 16 - from[1]];
  }
}

/** The face's shade under the inventory lights, as `include/light.glsl` computes it. */
function shade(normal: Vec3): number {
  const light = LIGHTS.reduce(
    (sum, direction) => sum + Math.max(0, dot(normal, direction)),
    0,
  );
  return Math.min(1, light * LIGHT_POWER + AMBIENT_LIGHT);
}

/** The face's tint as RGB factors: its fixed tint, or white when it has none. */
function tintFactors(face: Face, tints: GeometryRecipe['tints']): Vec3 {
  const tint = face.tintindex === undefined ? undefined : tints[face.tintindex];
  if (tint?.kind !== 'fixed') {
    return [1, 1, 1];
  }
  const channel = (at: number) =>
    Number.parseInt(tint.color.slice(at, at + 2), 16) / 255;
  return [channel(1), channel(3), channel(5)];
}

/**
 * The element's rotation `turn` about `origin`, and `stretch`, the same rotation with any rescale
 * folded in, as `CuboidRotation.computeTransform` builds it: rescale divides each axis by the
 * largest component of its rotated unit vector (`scaleFactorForAxis`), so a rotated face spans
 * the block again.
 */
function elementRotation(element: Element): {
  turn: Mat3;
  origin: Vec3;
  stretch: Mat3;
} {
  if (!element.rotation) {
    return { turn: IDENTITY, origin: [0, 0, 0], stretch: IDENTITY };
  }
  const { axis, angle, origin, rescale } = element.rotation;
  const turn = rotation(axis, angle);
  if (!rescale) {
    return { turn, origin, stretch: turn };
  }
  const factor = (k: 0 | 1 | 2) =>
    1 /
    Math.max(Math.abs(turn[0][k]), Math.abs(turn[1][k]), Math.abs(turn[2][k]));
  const factors: Vec3 = [factor(0), factor(1), factor(2)];
  return {
    turn,
    origin,
    stretch: [
      times(turn[0], factors),
      times(turn[1], factors),
      times(turn[2], factors),
    ],
  };
}

/**
 * The axis direction nearest `normal`, as `FaceBakery.findClosestDirection` picks it: the first
 * in `Direction` order wins a tie. Dot products within `TIE` of each other tie, so a face turned
 * exactly 45° picks the same axis whatever the last bit of sin 45° and cos 45° is.
 */
function nearestAxis(normal: Vec3): Vec3 {
  return DIRECTIONS.map((direction) => FACES[direction].normal).reduce(
    (best, axis) => (dot(normal, axis) > dot(normal, best) + TIE ? axis : best),
  );
}

/**
 * Whether Minecraft draws the face translucent (`FaceBakery.computeMaterialTransparency`): its
 * texture reference forces it, or a texel under its UV rectangle in any animation frame
 * (`SpriteContents.computeTransparency`) is neither fully transparent nor fully opaque
 * (`NativeImage.computeTransparency`). Each frame's rectangle is scanned in place on the sheet.
 */
function isTranslucent(
  face: Face,
  { drawn: { width, height }, sheet, offsets }: Frames,
  [u1, v1, u2, v2]: [number, number, number, number],
): boolean {
  if (face.forceTranslucent) {
    return true;
  }
  const left = Math.max(0, Math.floor((Math.min(u1, u2) / 16) * width));
  const right = Math.min(width, Math.ceil((Math.max(u1, u2) / 16) * width));
  const top = Math.max(0, Math.floor((Math.min(v1, v2) / 16) * height));
  const bottom = Math.min(height, Math.ceil((Math.max(v1, v2) / 16) * height));
  for (let f = 0; f < offsets.length; f += 2) {
    const frameLeft = offsets[f]!;
    const frameTop = offsets[f + 1]!;
    for (let y = frameTop + top; y < frameTop + bottom; y++) {
      for (let x = frameLeft + left; x < frameLeft + right; x++) {
        const alpha = sheet.pixels[(y * sheet.width + x) * 4 + 3];
        if (alpha !== 0 && alpha !== 255) {
          return true;
        }
      }
    }
  }
  return false;
}

/** Projects one element's front-facing faces to quads; back faces return nothing. */
function quads(
  element: Element,
  display: Display,
  tints: GeometryRecipe['tints'],
  textures: ReadonlyMap<string, Frames>,
  size: number,
): Quad[] {
  const { turn, origin, stretch } = elementRotation(element);
  // FaceBakery.rotateVertexBy, then ItemTransform.apply: translate, rotate and scale about the
  // block's centre.
  const project = (pick: Vec3): Vec3 => {
    const corner: Vec3 = [
      pick[0] ? element.to[0] : element.from[0],
      pick[1] ? element.to[1] : element.from[1],
      pick[2] ? element.to[2] : element.from[2],
    ];
    const placed = plus(apply(stretch, minus(corner, origin)), origin);
    const [x, y, z] = plus(
      apply(display.rotation, times(minus(placed, [8, 8, 8]), display.scale)),
      display.translation,
    );
    return [((x + 8) / 16) * size, ((8 - y) / 16) * size, z];
  };
  return DIRECTIONS.flatMap((direction): Quad[] => {
    const face = element.faces[direction];
    if (!face) {
      return [];
    }
    const { normal, corners } = FACES[direction];
    const topLeft = project(corners[0]);
    const across = minus(project(corners[1]), topLeft);
    const down = minus(project(corners[2]), topLeft);
    // Clockwise on screen means the face is turned away; edge-on faces cover nothing.
    if (across[0] * down[1] - across[1] * down[0] <= 0) {
      return [];
    }
    const frames = textures.get(face.texture);
    if (!frames) {
      throw new Error(`Missing texture ${face.texture}.`);
    }
    const uv = face.uv ?? defaultUv(direction, element.from, element.to);
    const [u1, v1, u2, v2] = uv;
    // Rotation turns the texture clockwise, so each face corner takes the UV corner
    // `rotation / 90` places before its own, counting clockwise from top-left.
    const clockwise: [number, number][] = [
      [u1, v1],
      [u2, v1],
      [u2, v2],
      [u1, v2],
    ];
    // `!`: rotation is 0, 90, 180 or 270 and the corner 0 to 3, so `% 4` lands on one of the four.
    const uvAt = (corner: number) =>
      clockwise[(corner + 4 - (face.rotation ?? 0) / 90) % 4]!;
    // Minecraft lights the axis direction nearest the rotated face, not the face itself.
    const light = shade(
      apply(display.rotation, nearestAxis(apply(turn, normal))),
    );
    const tint = tintFactors(face, tints);
    return [
      {
        origin: topLeft,
        across,
        down,
        uv: [uvAt(0), uvAt(1), uvAt(3)],
        texture: frames.drawn,
        colour: [tint[0] * light, tint[1] * light, tint[2] * light],
        translucent: isTranslucent(face, frames, uv),
      },
    ];
  });
}

/** A quad's depth at its centre. */
const centreDepth = ({ origin, across, down }: Quad) =>
  origin[2] + (across[2] + down[2]) / 2;

/**
 * Draws one model part as Minecraft 26.3 draws it in an inventory slot of `size` pixels.
 * `textures` holds every face texture's {@link Frames} by its resource id: one frame is drawn,
 * and all of them decide which faces are translucent. The result has straight alpha,
 * quantised to 8 bits once at the end.
 *
 * @throws Error when a face's texture is missing.
 */
export function rasterise(
  part: GeometryRecipe,
  textures: ReadonlyMap<string, Frames>,
  size: number,
): DecodedImage {
  const [rx, ry, rz] = part.gui.rotation;
  const display: Display = {
    // ItemTransform.apply: Quaternionf.rotationXYZ.
    rotation: multiply(
      multiply(rotation('x', rx), rotation('y', ry)),
      rotation('z', rz),
    ),
    translation: part.gui.translation,
    scale: part.gui.scale,
  };
  const faces = part.elements.flatMap((element) =>
    quads(element, display, part.tints, textures, size),
  );
  // Premultiplied colour and coverage, then the nearest depth drawn so far.
  const colour = new Float64Array(size * size * 4);
  const depth = new Float64Array(size * size).fill(-Infinity);
  for (const quad of faces.filter((face) => !face.translucent)) {
    draw(quad, size, colour, depth);
  }
  // Translucent quads are sorted far to near by their centres, keeping their order on a tie, as
  // `MeshData.decodeQuadCentroids` and `VertexSorting.ORTHOGRAPHIC_Z` sort them.
  for (const quad of faces
    .filter((face) => face.translucent)
    .sort((a, b) => centreDepth(a) - centreDepth(b))) {
    draw(quad, size, colour, depth);
  }
  return quantise(colour, size);
}

/**
 * Whether a quad parameter falls on the face under the top-left rule: `fromLeft` keeps
 * the edge at 0, otherwise the edge at 1.
 */
const onFace = (p: number, fromLeft: boolean) =>
  fromLeft ? p >= 0 && p < 1 : p > 0 && p <= 1;

/** Fills the pixels whose centres lie inside the quad, nearest-neighbour sampled and depth-tested. */
function draw(
  quad: Quad,
  size: number,
  colour: Float64Array,
  depth: Float64Array,
) {
  const { origin, across, down, texture, translucent } = quad;
  const [[u0, v0], [u1, v1], [u2, v2]] = quad.uv;
  const area = across[0] * down[1] - across[1] * down[0];
  const xs = [0, across[0], down[0], across[0] + down[0]].map(
    (dx) => origin[0] + dx,
  );
  const ys = [0, across[1], down[1], across[1] + down[1]].map(
    (dy) => origin[1] + dy,
  );
  const left = Math.max(0, Math.floor(Math.min(...xs)));
  const right = Math.min(size - 1, Math.ceil(Math.max(...xs)));
  const top = Math.max(0, Math.floor(Math.min(...ys)));
  const bottom = Math.min(size - 1, Math.ceil(Math.max(...ys)));
  // The top-left rule: a centre on an edge belongs to the face on the edge's right, or below a
  // level edge, so faces that share an edge cover it once. Each flag says whether the edge where
  // the parameter is 0 is that left or top edge.
  const sFromLeft = down[1] > 0 || (down[1] === 0 && down[0] < 0);
  const tFromLeft = across[1] < 0 || (across[1] === 0 && across[0] > 0);
  const texel = (u: number, v: number) => {
    const x = Math.floor((u / 16) * texture.width);
    const y = Math.floor((v / 16) * texture.height);
    return (
      (Math.min(texture.height - 1, Math.max(0, y)) * texture.width +
        Math.min(texture.width - 1, Math.max(0, x))) *
      4
    );
  };
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const dx = x + 0.5 - origin[0];
      const dy = y + 0.5 - origin[1];
      // The pixel centre as origin + s·across + t·down.
      const s = (dx * down[1] - dy * down[0]) / area;
      const t = (across[0] * dy - across[1] * dx) / area;
      if (!onFace(s, sFromLeft) || !onFace(t, tFromLeft)) {
        continue;
      }
      const z = origin[2] + s * across[2] + t * down[2];
      const i = y * size + x;
      if (z < depth[i]! - DEPTH_TOLERANCE) {
        continue;
      }
      const k = texel(
        u0 + s * (u1 - u0) + t * (u2 - u0),
        v0 + s * (v1 - v0) + t * (v2 - v0),
      );
      const alpha = texture.pixels[k + 3]! / 255;
      if (alpha < ALPHA_CUTOUT) {
        continue;
      }
      // Translucent quads blend with `BlendFunction.TRANSLUCENT`: colour by source alpha, and
      // coverage by one and one minus source alpha. Opaque quads replace what is there.
      const keep = translucent ? 1 - alpha : 0;
      for (let c = 0; c < 3; c++) {
        colour[i * 4 + c] =
          (texture.pixels[k + c]! / 255) * quad.colour[c]! * alpha +
          colour[i * 4 + c]! * keep;
      }
      colour[i * 4 + 3] = alpha + colour[i * 4 + 3]! * keep;
      if (!translucent) {
        depth[i] = z;
      }
    }
  }
}

/** A channel from 0 to 1 as an 8-bit level, clamped to that range. */
const byteLevel = (value: number) =>
  Math.round(Math.min(1, Math.max(0, value)) * 255);

/** Un-premultiplies the accumulated colour and rounds every channel to 8 bits. */
function quantise(colour: Float64Array, size: number): DecodedImage {
  const pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = colour[i + 3]!;
    if (alpha === 0) {
      continue;
    }
    for (let c = 0; c < 3; c++) {
      pixels[i + c] = byteLevel(colour[i + c]! / alpha);
    }
    pixels[i + 3] = byteLevel(alpha);
  }
  return { width: size, height: size, pixels };
}
