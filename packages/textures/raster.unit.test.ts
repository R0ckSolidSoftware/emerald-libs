import { expect, test } from 'vitest';
import type { GeometryRecipe } from '../importer/src/minecraft/recipes.ts';
import { animationFrames } from './image-ops.ts';
import type { Frames } from './image-ops.ts';
import type { DecodedImage } from './png.ts';
import { rasterise, sinCos } from './raster.ts';

type Element = GeometryRecipe['elements'][number];
type Face = NonNullable<Element['faces']['north']>;
type Direction = keyof Element['faces'];

const DIRECTIONS: Direction[] = [
  'down',
  'up',
  'north',
  'south',
  'west',
  'east',
];
/** Minecraft's default block pose in the inventory. */
const BLOCK_GUI: GeometryRecipe['gui'] = {
  rotation: [30, 225, 0],
  translation: [0, 0, 0],
  scale: [0.625, 0.625, 0.625],
};
/** Looks straight at the south face, at full size. */
const FLAT_GUI: GeometryRecipe['gui'] = {
  rotation: [0, 0, 0],
  translation: [0, 0, 0],
  scale: [1, 1, 1],
};

/** A one-texel texture of one colour. */
function solid(rgba: number[]): DecodedImage {
  return { width: 1, height: 1, pixels: new Uint8Array(rgba) };
}

/** Each test texture, drawn as a single frame. */
const IMAGES = {
  white: solid([255, 255, 255, 255]),
  red: solid([255, 0, 0, 255]),
  blue: solid([0, 0, 255, 255]),
  faint: solid([255, 255, 255, 25]),
  dim: solid([255, 255, 255, 26]),
  glassRed: solid([255, 0, 0, 128]),
  glassGreen: solid([0, 255, 0, 128]),
  // Red top-left, green top-right, blue bottom-left, white bottom-right.
  markers: {
    width: 2,
    height: 2,
    pixels: new Uint8Array([
      255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255,
    ]),
  },
};
/** A texture without animation. */
function still(image: DecodedImage): Frames {
  return animationFrames(image, undefined);
}

/** A one-texel texture of one colour, opaque in the frame drawn and translucent in the next. */
function pulsing(rgb: number[]): Frames {
  return animationFrames(
    { width: 1, height: 2, pixels: new Uint8Array([...rgb, 255, ...rgb, 128]) },
    { animation: {} },
  );
}

const TEXTURES: ReadonlyMap<string, Frames> = new Map(
  Object.entries(IMAGES).map(([id, image]) => [id, still(image)]),
);

/** A face drawing `texture`, with any extra face fields. */
function face(texture: string, extra: Partial<Face> = {}): Face {
  return { texture, atlas: 'minecraft:blocks', ...extra };
}

/** An element with only the given faces. */
function element(
  from: Element['from'],
  to: Element['to'],
  faces: Element['faces'],
): Element {
  return { from, to, faces };
}

/** An element whose every face draws `texture`. */
function box(
  from: Element['from'],
  to: Element['to'],
  texture: string,
  extra: Partial<Element> = {},
): Element {
  return {
    ...element(
      from,
      to,
      Object.fromEntries(DIRECTIONS.map((d) => [d, face(texture)])),
    ),
    ...extra,
  };
}

/** A model part with the given elements, pose and tints. */
function part(
  elements: Element[],
  gui = BLOCK_GUI,
  tints: GeometryRecipe['tints'] = [],
): GeometryRecipe {
  return { kind: 'model', model: 'test:model', elements, gui, tints };
}

/** The RGBA of one output pixel. */
function pixel(image: DecodedImage, x: number, y: number): number[] {
  const i = (y * image.width + x) * 4;
  return [...image.pixels.subarray(i, i + 4)];
}

/** Which colour channels of a pixel are lit: 'r', 'g', 'b' or a mix such as 'rgb'. */
function channels(image: DecodedImage, x: number, y: number): string {
  const [r = 0, g = 0, b = 0] = pixel(image, x, y);
  return [r > 0 ? 'r' : '', g > 0 ? 'g' : '', b > 0 ? 'b' : ''].join('');
}

/** Asserts an opaque grey pixel whose level is within one of `shade · 255`. */
function assertShade(image: DecodedImage, x: number, y: number, shade: number) {
  const [r = 0, g, b, a] = pixel(image, x, y);
  expect(a).toBe(255);
  expect(r === g && g === b, `grey at ${x},${y}`).toBe(true);
  expect(
    Math.abs(r - shade * 255) <= 1,
    `level ${r} at ${x},${y} for shade ${shade}`,
  ).toBe(true);
}

test('computes sine and cosine exactly at right angles and to pinned bits elsewhere', () => {
  for (const [degrees, sin, cos] of [
    [0, 0, 1],
    [90, 1, 0],
    [180, 0, -1],
    [270, -1, 0],
    [-90, -1, 0],
    [360, 0, 1],
  ] as const) {
    expect(sinCos(degrees), `${degrees}°`).toStrictEqual([sin, cos]);
  }

  // Within an ulp of the true values; any platform that rounds differently fails here.
  expect([22.5, 30, 45, 135, 225, 340].map(sinCos)).toStrictEqual([
    [0.3826834323650898, 0.9238795325112867],
    [0.49999999999999994, 0.8660254037844387],
    [0.7071067811865475, 0.7071067811865476],
    [0.7071067811865476, -0.7071067811865475],
    [-0.7071067811865475, -0.7071067811865476],
    [-0.3420201433256687, 0.9396926207859084],
  ]);
});

test('lights a block cube like the inventory: bright top, mid left side, dark right side', () => {
  const image = rasterise(
    part([box([0, 0, 0], [16, 16, 16], 'white')]),
    TEXTURES,
    32,
  );

  expect(image.width).toBe(32);
  expect(image.height).toBe(32);
  assertShade(image, 16, 6, 1);
  assertShade(image, 9, 18, 0.6505);
  assertShade(image, 23, 18, 0.4);
  expect(pixel(image, 0, 0)).toStrictEqual([0, 0, 0, 0]);
});

test('keeps a texture upright on a face, and UV rotation turns it clockwise', () => {
  /** The colours at the image's top-left, top-right, bottom-left and bottom-right quarters. */
  const quarters = (extra: Partial<Face>) => {
    const image = rasterise(
      part(
        [element([0, 0, 0], [16, 16, 16], { south: face('markers', extra) })],
        FLAT_GUI,
      ),
      TEXTURES,
      16,
    );
    return [
      channels(image, 4, 4),
      channels(image, 12, 4),
      channels(image, 4, 12),
      channels(image, 12, 12),
    ];
  };

  expect(quarters({})).toStrictEqual(['r', 'g', 'b', 'rgb']);
  expect(quarters({ rotation: 90 })).toStrictEqual(['b', 'r', 'rgb', 'g']);
});

test('multiplies a face by its fixed tint', () => {
  const tinted = box([0, 0, 0], [16, 16, 16], 'white');
  tinted.faces.up = face('white', { tintindex: 0 });
  const image = rasterise(
    part([tinted], BLOCK_GUI, [{ kind: 'fixed', color: '#ff8000' }]),
    TEXTURES,
    32,
  );

  // The top face is fully lit, so only the tint changes it.
  expect(pixel(image, 16, 6)).toStrictEqual([255, 128, 0, 255]);
  assertShade(image, 9, 18, 0.6505);
});

test('rotates an element about x, y or z, rescaling it across the rotation', () => {
  // Each pose looks straight at a bar lying across the view, whose rotation axis points at the
  // camera. A 45° turn takes it to the rising diagonal, and rescale stretches it by √2 so it
  // reaches past the unscaled bar's radius into the corners.
  const views = [
    { axis: 'x', rotation: [0, -90, 0], from: [7, 7, 0], to: [9, 9, 16] },
    { axis: 'y', rotation: [90, 0, 0], from: [0, 7, 7], to: [16, 9, 9] },
    { axis: 'z', rotation: [0, 0, 0], from: [0, 7, 7], to: [16, 9, 9] },
  ] as const;
  for (const { axis, rotation, from, to } of views) {
    const image = rasterise(
      part(
        [
          box([...from], [...to], 'white', {
            rotation: { origin: [8, 8, 8], axis, angle: 45, rescale: true },
          }),
        ],
        { ...FLAT_GUI, rotation: [...rotation] },
      ),
      TEXTURES,
      16,
    );
    const covered = (x: number, y: number) => pixel(image, x, y)[3] === 255;

    expect(covered(14, 1) && covered(1, 14), `${axis}: rising diagonal`).toBe(
      true,
    );
    expect(
      !covered(1, 1) && !covered(14, 14),
      `${axis}: falling diagonal`,
    ).toBe(true);
  }
});

test('lights a rotated face as the axis direction nearest it', () => {
  /** The distinct grey levels of a cube's visible faces. */
  const levels = (rotation: Element['rotation']) => {
    const image = rasterise(
      part([box([0, 0, 0], [16, 16, 16], 'white', rotation && { rotation })]),
      TEXTURES,
      32,
    );
    const lit = image.pixels.filter(
      (_, i) => i % 4 === 0 && image.pixels[i + 3] !== 0,
    );
    return [...new Set(lit)].sort((a, b) => a - b);
  };

  // Turned 22.5° about y, each side is still nearest its own axis, so it keeps that axis's shade.
  expect(levels({ origin: [8, 8, 8], axis: 'y', angle: 22.5 })).toStrictEqual(
    levels(undefined),
  );
});

test('draws only faces turned towards the camera, nearest in front', () => {
  const slab = (from: Element['from'], to: Element['to'], texture: string) =>
    element(from, to, { south: face(texture), north: face('white') });
  // The nearer red half comes first, so drawing order alone would put the blue one on top.
  const image = rasterise(
    part(
      [
        slab([0, 0, 12], [8, 16, 16], 'red'),
        slab([0, 0, 0], [16, 16, 4], 'blue'),
      ],
      FLAT_GUI,
    ),
    TEXTURES,
    16,
  );

  expect(channels(image, 4, 8)).toBe('r');
  expect(channels(image, 12, 8)).toBe('b');

  const back = rasterise(
    part(
      [element([0, 0, 0], [16, 16, 16], { north: face('white') })],
      FLAT_GUI,
    ),
    TEXTURES,
    16,
  );
  expect(back.pixels.every((value) => value === 0)).toBe(true);
});

test('discards texels below a tenth of full alpha', () => {
  const coverage = (texture: string) =>
    pixel(
      rasterise(
        part(
          [element([0, 0, 0], [16, 16, 16], { south: face(texture) })],
          FLAT_GUI,
        ),
        TEXTURES,
        16,
      ),
      8,
      8,
    )[3];

  expect(coverage('faint')).toBe(0);
  expect(coverage('dim')).toBe(26);
});

test('blends translucent faces over opaque ones, far to near', () => {
  const pane = (z: number, texture: string) =>
    element([0, 0, z], [16, 16, z], { south: face(texture) });
  // Nearest first, so drawing in order would blend them the wrong way round.
  const panes = [pane(12, 'glassGreen'), pane(8, 'glassRed')];
  const [r = 0, g = 0, b = 0, a] = pixel(
    rasterise(part([...panes, pane(0, 'blue')], FLAT_GUI), TEXTURES, 16),
    8,
    8,
  );
  expect(a).toBe(255);
  expect(g > r && b > 0, `${r} ${g} ${b}`).toBe(true);

  // Two half-covering panes over nothing leave 1 − (1 − 128/255)² coverage, and the nearer green
  // outweighs the red behind it by 1 / (1 − 128/255).
  const [r2 = 0, g2 = 0, b2, a2] = pixel(
    rasterise(part(panes, FLAT_GUI), TEXTURES, 16),
    8,
    8,
  );
  expect(a2).toBe(192);
  expect(b2).toBe(0);
  expect(Math.abs(g2 / r2 - 255 / 127) < 0.05, `${r2} ${g2}`).toBe(true);
});

/**
 * Which colour channels show at (3, 8) where a white pane turned 45° about y crosses a small red
 * one. The white pane is nearer there, but its centre is farther, so only the translucent pass,
 * which sorts by centre, draws the red one on top.
 */
function paneOnTop(white: Frames, red: Frames): string {
  return channels(
    rasterise(
      part(
        [
          {
            ...element([0, 0, 8], [16, 16, 8], { south: face('white') }),
            rotation: { origin: [8, 8, 8], axis: 'y', angle: 45 },
          },
          element([1, 6, 10], [5, 10, 10], { south: face('red') }),
        ],
        FLAT_GUI,
      ),
      new Map([
        ['white', white],
        ['red', red],
      ]),
      16,
    ),
    3,
    8,
  );
}

test('judges a face translucent over every animation frame, not only the one drawn', () => {
  expect(paneOnTop(still(IMAGES.white), still(IMAGES.red))).toBe('rgb');
  expect(paneOnTop(pulsing([255, 255, 255]), pulsing([255, 0, 0]))).toBe('r');
});

test('judges translucency over a 4096 × 4096 sheet of one-texel frames in place', () => {
  // 16,777,216 opaque frames but the last, the sheet's only translucent texel.
  const sheet = (rgb: number[]): DecodedImage => {
    const pixels = new Uint8Array(4096 * 4096 * 4);
    pixels.set([...rgb, 255]);
    for (let filled = 4; filled < pixels.length; filled *= 2) {
      pixels.copyWithin(filled, 0, filled);
    }
    pixels[pixels.length - 1] = 128;
    return { width: 4096, height: 4096, pixels };
  };
  const metadata = { animation: { width: 1, height: 1 } };

  expect(
    paneOnTop(
      animationFrames(sheet([255, 255, 255]), metadata),
      animationFrames(sheet([255, 0, 0]), metadata),
    ),
  ).toBe('r');
});

test('returns straight colour, not premultiplied, where a translucent face covers nothing', () => {
  const centre = (texture: string) =>
    pixel(
      rasterise(
        part(
          [element([0, 0, 0], [16, 16, 16], { south: face(texture) })],
          FLAT_GUI,
        ),
        TEXTURES,
        16,
      ),
      8,
      8,
    );
  const [red] = centre('red');

  expect(centre('glassRed')).toStrictEqual([red, 0, 0, 128]);
});

test('covers a pixel centre on an edge shared by two faces once', () => {
  // The panes meet at x = 8.5, the centre of pixel column 8.
  const half = (from: number, to: number) =>
    element([from, 0, 8], [to, 16, 8], { south: face('glassRed') });
  const image = rasterise(
    part([half(0, 8.5), half(8.5, 16)], FLAT_GUI),
    TEXTURES,
    16,
  );

  expect(pixel(image, 8, 8)[3]).toBe(128);
});
