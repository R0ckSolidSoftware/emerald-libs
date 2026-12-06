import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  composite,
  crop,
  animationFrames,
  pad,
  resize,
  tint,
  trimToInk,
} from './image-ops.ts';
import type { DecodedImage } from './png.ts';

/** Builds an image from rows of RGBA pixels. */
function image(rows: (readonly number[])[][]): DecodedImage {
  return {
    width: rows[0]?.length ?? 0,
    height: rows.length,
    pixels: new Uint8Array(rows.flat(2)),
  };
}

// The expected tint and composite pixels are what `sharp` 0.35.5 produced for the same inputs.

test('a tint multiplies each channel by its own factor and keeps fractional alpha', () => {
  // 147 / 255 × 85 is 49 exactly, which double arithmetic floors to 48; sharp gives 49.
  assert.deepEqual(
    tint(image([[[85, 85, 85, 77]]]), '#9380ff').pixels,
    new Uint8Array([49, 42, 85, 77]),
  );
});

test('overlapping translucent layers composite in source order with float32 arithmetic', () => {
  // Double arithmetic gives 225 for blue.
  const base = image([[[177, 14, 159, 170]]]);
  const top = image([[[243, 18, 249, 165]]]);
  assert.deepEqual(
    composite([base, top]).pixels,
    new Uint8Array([225, 16, 224, 225]),
  );
});

test('a smaller layer is upscaled by nearest neighbour onto the largest layer’s canvas', () => {
  const clear = [0, 0, 0, 0];
  const canvas = image(
    Array.from({ length: 4 }, () => [clear, clear, clear, clear]),
  );
  const [a, b, c, d] = [
    [255, 0, 0, 255],
    [0, 255, 0, 255],
    [0, 0, 255, 255],
    [9, 9, 9, 255],
  ];
  assert.deepEqual(
    composite([
      canvas,
      image([
        [a, b],
        [c, d],
      ]),
    ]),
    image([
      [a, a, b, b],
      [a, a, b, b],
      [c, c, d, d],
      [c, c, d, d],
    ]),
  );
});

test('animation frames start with the declared first frame, then each other listed frame once', () => {
  // A 2 × 6 strip of three square frames, whose red channel numbers its rows.
  const row = (y: number) => [
    [y, 0, 0, 255],
    [y, 0, 0, 255],
  ];
  const strip = image([0, 1, 2, 3, 4, 5].map(row));
  const frame = (index: number) => image([2 * index, 2 * index + 1].map(row));
  /** The frames on `strip`, with each one's left and top. */
  const frames = (drawn: number, offsets: number[]) => ({
    drawn: frame(drawn),
    sheet: strip,
    offsets: new Uint32Array(offsets),
  });
  assert.deepEqual(animationFrames(strip, undefined), {
    drawn: strip,
    sheet: strip,
    offsets: new Uint32Array([0, 0]),
  });
  assert.deepEqual(
    animationFrames(strip, { animation: {} }),
    frames(0, [0, 0, 0, 2, 0, 4]),
  );
  // Repeats are listed once, and Minecraft skips a later index outside the strip.
  assert.deepEqual(
    animationFrames(strip, {
      animation: { frames: [{ index: 2, time: 5 }, 0, 2, 7] },
    }),
    frames(2, [0, 4, 0, 0]),
  );
  for (const animation of [
    'loop',
    { frames: [3] },
    { frames: [-1] },
    { frames: {} },
    { height: 4 },
    { width: 0 },
  ]) {
    assert.throws(() => animationFrames(strip, { animation }), /animation/);
  }
});

test('a frame past column 65,535 keeps its full offset', () => {
  // The decoder caps the pixel count, not each side, so a sheet can be this wide.
  const width = 65_537;
  const sheet = { width, height: 1, pixels: new Uint8Array(width * 4) };
  const frames = animationFrames(sheet, {
    animation: { width: 1, height: 1, frames: [65_536] },
  });
  assert.deepEqual([...frames.offsets], [65_536, 0]);
});

test('a glyph is cropped from its sheet, trimmed to its ink, scaled crisply and padded', () => {
  // Font sheets keep a colour under transparent pixels; scaling clears it, as sharp's did.
  const [o, w, X] = [
    [0, 0, 0, 0],
    [255, 255, 255, 0],
    [255, 255, 255, 255],
  ];
  const sheet = image([
    [X, X, X, X, X],
    [X, w, X, w, w],
    [X, w, w, X, w],
  ]);
  const glyph = trimToInk(
    crop(sheet, { left: 1, top: 1, width: 4, height: 2 }),
  );
  assert.deepEqual(
    pad(resize(glyph, glyph.width * 2, glyph.height * 2), {
      top: 1,
      bottom: 0,
      left: 1,
      right: 1,
    }),
    image([
      [o, o, o, o, o, o],
      [o, X, X, o, o, o],
      [o, X, X, o, o, o],
      [o, o, o, X, X, o],
      [o, o, o, X, X, o],
    ]),
  );
});
