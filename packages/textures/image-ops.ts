import type { DecodedImage } from './png.ts';

// Pixel operations on decoded images for native sprites and glyphs. Their arithmetic matches what
// `sharp` did to the pinned sources, so sprites and glyphs kept their pixels when it was replaced.
// A change to what they output changes icon pixels, so bump `RENDERER.revision` in
// `packages/importer/src/manifest.ts`; `crop`, `resize`, `trimToInk` and `pad` also draw glyphs,
// so bump `GLYPH_REVISION` there too when they change.
//
// Typed-array and channel reads use `!` where a loop bound or `% 4` keeps the index in range;
// `noUncheckedIndexedAccess` cannot see either.

/** A rectangle of an image, in pixels from its top-left corner. */
export type Region = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/**
 * Copies a region out of an image.
 *
 * @throws Error when the region is empty or reaches outside the image.
 */
export function crop(
  image: DecodedImage,
  { left, top, width, height }: Region,
): DecodedImage {
  if (
    width < 1 ||
    height < 1 ||
    left < 0 ||
    top < 0 ||
    left + width > image.width ||
    top + height > image.height
  ) {
    throw new Error(
      `Region ${width} × ${height} at (${left}, ${top}) is outside the ${image.width} × ${image.height} image.`,
    );
  }
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const from = ((top + y) * image.width + left) * 4;
    pixels.set(image.pixels.subarray(from, from + width * 4), y * width * 4);
  }
  return { width, height, pixels };
}

/** Narrows optional image metadata without accepting arrays as records. */
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * A texture's animation frames, left in place on their sheet. Only the drawn frame is
 * copied; every other frame costs eight bytes of `offsets`, so memory stays bounded by the
 * decoder's pixel limit (at worst, 4096 × 4096 one-pixel frames take 128 MiB of offsets).
 */
export type Frames = {
  /** The frame drawn, copied out of the sheet. */
  drawn: DecodedImage;
  /** The whole texture. */
  sheet: DecodedImage;
  /** Each frame's left and top on the sheet, in pairs: the drawn frame, then each other once. */
  offsets: Uint32Array;
};

/**
 * A frame's width or height as an animation declares it, or `fallback` when it declares none.
 *
 * @throws Error when the declared value is not a whole number within the bounds below.
 */
function frameDimension(value: unknown, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 4096
  ) {
    throw new Error('Invalid animation frame dimension.');
  }
  return value;
}

/**
 * Finds the frames a texture's `.mcmeta` animation declares. A texture without animation is
 * a single frame.
 *
 * @remarks
 * Frames are square by default, the length of the shorter side; a declared width or height
 * alone makes the other dimension the whole image's. Frames are numbered across, then down.
 * The first frame is the first entry of `frames`, a number or an `{ index }` record, or
 * frame 0 when `frames` is absent or empty, which lists every frame in order. The rest
 * follow in listed order without repeats, skipping indices outside the image as Minecraft
 * does: icons draw the first, and Minecraft judges a face's translucency over them all.
 *
 * @param metadata - The texture's parsed `.mcmeta`, if it has one.
 * @throws Error when the animation is malformed, its frames do not tile the image, or the
 * first frame is out of range.
 */
export function animationFrames(
  image: DecodedImage,
  metadata: unknown,
): Frames {
  if (!record(metadata) || !('animation' in metadata)) {
    return { drawn: image, sheet: image, offsets: new Uint32Array(2) };
  }
  const { animation } = metadata;
  if (!record(animation)) {
    throw new Error('Invalid animation metadata.');
  }
  const { width, height } = image;
  const square = Math.min(width, height);
  const frameWidth = frameDimension(
    animation.width,
    animation.height === undefined ? square : width,
  );
  const frameHeight = frameDimension(
    animation.height,
    animation.width === undefined ? square : height,
  );
  const { frames } = animation;
  if (frames !== undefined && !Array.isArray(frames)) {
    throw new Error('Invalid animation frames.');
  }
  const columns = width / frameWidth;
  const rows = height / frameHeight;
  if (!Number.isInteger(columns) || !Number.isInteger(rows)) {
    throw new Error('Invalid animation frames: they do not tile the texture.');
  }
  const count = columns * rows;
  const inImage = (index: unknown): index is number =>
    typeof index === 'number' &&
    Number.isInteger(index) &&
    index >= 0 &&
    index < count;
  // Without a list every frame is in order, so only a listed animation needs its indices kept.
  const listed = frames?.length
    ? frames.map((entry) => (record(entry) ? entry.index : entry))
    : undefined;
  const first = listed ? listed[0] : 0;
  if (!inImage(first)) {
    throw new Error('Invalid first animation frame.');
  }
  const order = listed && [...new Set([first, ...listed.filter(inImage)])];
  const length = order?.length ?? count;
  // The decoder caps the pixel count, not each side, so an offset can pass 65,535.
  const offsets = new Uint32Array(length * 2);
  for (let i = 0; i < length; i++) {
    // `!`: `i` is below `order.length` whenever `order` is set.
    const index = order ? order[i]! : i;
    offsets[2 * i] = (index % columns) * frameWidth;
    offsets[2 * i + 1] = Math.floor(index / columns) * frameHeight;
  }
  return {
    drawn: crop(image, {
      left: (first % columns) * frameWidth,
      top: Math.floor(first / columns) * frameHeight,
      width: frameWidth,
      height: frameHeight,
    }),
    sheet: image,
    offsets,
  };
}

/**
 * Multiplies each colour channel by a fixed colour's, keeping alpha. Each channel becomes
 * `Math.trunc(Math.fround((c / 255) * v))`, the float32 result `sharp` truncated.
 *
 * @param color - `#rrggbb`, as a fixed layer tint records it.
 */
export function tint(image: DecodedImage, color: string): DecodedImage {
  const factors = [1, 3, 5].map(
    (offset) => Number.parseInt(color.slice(offset, offset + 2), 16) / 255,
  );
  const pixels = image.pixels.map((value, index) =>
    index % 4 === 3
      ? value
      : Math.trunc(Math.fround(factors[index % 4]! * value)),
  );
  return { ...image, pixels };
}

/**
 * Stacks layers in source order with source-over on a transparent canvas the size of the
 * largest layer, upscaling smaller layers with {@link resize}. A single layer is returned
 * as it is.
 *
 * @remarks
 * Every step is float32, as in libvips's vector path, which `sharp` took for RGBA8: channels
 * are scaled to 0–1 and premultiplied, blended with `a = aA + aB × (1 − aA)` and
 * `C = A + (1 − aA) × B`, then unpremultiplied, scaled by 255 and truncated.
 *
 * @throws Error when there are no layers.
 */
export function composite(layers: readonly DecodedImage[]): DecodedImage {
  const [first] = layers;
  if (!first) {
    throw new Error('Missing image layers.');
  }
  if (layers.length === 1) {
    return first;
  }
  const width = Math.max(...layers.map((layer) => layer.width));
  const height = Math.max(...layers.map((layer) => layer.height));
  const sources = layers.map((layer) => resize(layer, width, height).pixels);
  const f = Math.fround;
  const pixels = new Uint8Array(width * height * 4);
  for (let o = 0; o < pixels.length; o += 4) {
    // The premultiplied colour and the alpha of the stack so far, from 0 to 1.
    const colour = [0, 0, 0];
    let alpha = 0;
    for (const source of sources) {
      const top = f(source[o + 3]! / 255);
      const under = f(1 - top);
      for (let c = 0; c < 3; c++) {
        colour[c] = f(f(f(source[o + c]! / 255) * top) + f(under * colour[c]!));
      }
      alpha = f(top + f(alpha * under));
    }
    for (let c = 0; c < 3; c++) {
      pixels[o + c] =
        alpha === 0 ? 0 : Math.trunc(f(f(colour[c]! / alpha) * 255));
    }
    pixels[o + 3] = Math.trunc(f(alpha * 255));
  }
  return { width, height, pixels };
}

/**
 * Resizes by nearest neighbour: output pixel `x` takes source column `⌊x × width / newWidth⌋`,
 * and likewise for rows. A resize to the same size returns the image as it is.
 *
 * @remarks
 * This matches `sharp` for enlargements by whole factors, the only ones the pinned sprites
 * and glyphs need, including that a fully transparent pixel loses its colour, because
 * `sharp` premultiplied alpha around the resize. It differs where `sharp` lost precision:
 * `sharp` stored the premultiplied colour of a translucent pixel in 8 bits, and picked other
 * source pixels for some fractional factors.
 */
export function resize(
  image: DecodedImage,
  width: number,
  height: number,
): DecodedImage {
  if (width === image.width && height === image.height) {
    return image;
  }
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const row = Math.floor((y * image.height) / height) * image.width;
    for (let x = 0; x < width; x++) {
      const from = (row + Math.floor((x * image.width) / width)) * 4;
      // A transparent pixel is skipped, leaving the transparent black the array starts as.
      if (image.pixels[from + 3]) {
        pixels.set(image.pixels.subarray(from, from + 4), (y * width + x) * 4);
      }
    }
  }
  return { width, height, pixels };
}

/**
 * Crops an image to the columns from its first to its last with any pixel that is not fully
 * transparent. An image with no ink keeps all its columns.
 */
export function trimToInk(image: DecodedImage): DecodedImage {
  const { width, height, pixels } = image;
  const inked = Array.from({ length: width }, (_, x) => x).filter((x) =>
    Array.from({ length: height }, (_, y) => y).some(
      (y) => pixels[(y * width + x) * 4 + 3] !== 0,
    ),
  );
  const left = inked[0] ?? 0;
  const right = inked.at(-1) ?? width - 1;
  return crop(image, { left, top: 0, width: right - left + 1, height });
}

/** Adds transparent black pixels around an image. */
export function pad(
  image: DecodedImage,
  edges: { top: number; bottom: number; left: number; right: number },
): DecodedImage {
  const width = image.width + edges.left + edges.right;
  const height = image.height + edges.top + edges.bottom;
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < image.height; y++) {
    pixels.set(
      image.pixels.subarray(y * image.width * 4, (y + 1) * image.width * 4),
      ((edges.top + y) * width + edges.left) * 4,
    );
  }
  return { width, height, pixels };
}
