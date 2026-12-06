import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { decodePng, encodePng } from './png.ts';

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

/** Builds one PNG chunk: length, type, data and CRC. */
function chunk(type: string, data: ArrayLike<number> = []): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), Buffer.from(data)]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length - 4);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** An `IHDR` chunk; compression and filter methods are always 0. */
function ihdr(
  width: number,
  height: number,
  depth: number,
  colorType: number,
  interlace = 0,
) {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width, 0);
  data.writeUInt32BE(height, 4);
  data.set([depth, colorType, 0, 0, interlace], 8);
  return chunk('IHDR', data);
}

/** Compresses filtered rows, each led by its filter byte, into data for `IDAT` chunks. */
function deflateRows(rows: number[][]): Buffer {
  return deflateSync(Buffer.from(rows.flat()));
}

/** A whole PNG file: the signature, the given chunks, then `IEND`. */
function png(...chunks: Buffer[]): Uint8Array {
  return Buffer.concat([Buffer.from(SIGNATURE), ...chunks, chunk('IEND')]);
}

/** Expands grey samples to opaque RGBA. */
function grey(...samples: number[]): Uint8Array {
  return new Uint8Array(samples.flatMap((v) => [v, v, v, 255]));
}

test('decodes RGBA split over several IDAT chunks, skipping ancillary chunks', () => {
  // Two pixels per row, Sub filter: each byte is stored as the difference from the pixel to its left.
  const data = deflateRows([
    [1, 10, 20, 30, 255, 5, 5, 5, 0],
    [1, 1, 2, 3, 4, 250, 250, 250, 252],
  ]);
  const bytes = png(
    ihdr(2, 2, 8, 6),
    chunk('tEXt', Buffer.from('Comment\0hello')),
    chunk('IDAT', data.subarray(0, 5)),
    chunk('IDAT', data.subarray(5)),
  );

  assert.deepEqual(decodePng(bytes), {
    width: 2,
    height: 2,
    pixels: new Uint8Array([
      10, 20, 30, 255, 15, 25, 35, 255, 1, 2, 3, 4, 251, 252, 253, 0,
    ]),
  });
});

test('expands grey, grey with alpha and RGB, keeping the colour under a tRNS key', () => {
  const rgb = png(
    ihdr(2, 1, 8, 2),
    chunk('tRNS', [0, 4, 0, 5, 0, 6]),
    chunk('IDAT', deflateRows([[0, 1, 2, 3, 4, 5, 6]])),
  );
  assert.deepEqual(
    decodePng(rgb).pixels,
    new Uint8Array([1, 2, 3, 255, 4, 5, 6, 0]),
  );

  const greyAlpha = png(
    ihdr(2, 1, 8, 4),
    chunk('IDAT', deflateRows([[0, 7, 200, 9, 0]])),
  );
  assert.deepEqual(
    decodePng(greyAlpha).pixels,
    new Uint8Array([7, 7, 7, 200, 9, 9, 9, 0]),
  );

  const greyKey = png(
    ihdr(2, 1, 8, 0),
    chunk('tRNS', [0, 20]),
    chunk('IDAT', deflateRows([[0, 10, 20]])),
  );
  assert.deepEqual(
    decodePng(greyKey).pixels,
    new Uint8Array([10, 10, 10, 255, 20, 20, 20, 0]),
  );

  // 2-bit samples 0, 1, 2, 3, 1 pad the row to two bytes; the key matches the unscaled sample 1.
  const subByte = png(
    ihdr(5, 1, 2, 0),
    chunk('tRNS', [0, 1]),
    chunk('IDAT', deflateRows([[0, 0b0001_1011, 0b0100_0000]])),
  );
  assert.deepEqual(
    decodePng(subByte).pixels,
    new Uint8Array([
      0, 0, 0, 255, 85, 85, 85, 0, 170, 170, 170, 255, 255, 255, 255, 255, 85,
      85, 85, 0,
    ]),
  );
});

test('looks up palette indices at every depth, with tRNS alpha for the first entries', () => {
  const palette = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120];
  const rgba = [
    [10, 20, 30, 0],
    [40, 50, 60, 128],
    [70, 80, 90, 255],
    [100, 110, 120, 255],
  ];
  // Three pixels per row; sub-byte rows are padded to a whole byte.
  const images = [
    {
      depth: 1,
      entries: 2,
      indices: [0, 1, 1, 1, 0, 0],
      packed: [[0b0110_0000], [0b1000_0000]],
    },
    {
      depth: 2,
      entries: 4,
      indices: [0, 1, 2, 3, 2, 1],
      packed: [[0b0001_1000], [0b1110_0100]],
    },
    {
      depth: 4,
      entries: 4,
      indices: [0, 1, 2, 3, 2, 1],
      packed: [
        [0x01, 0x20],
        [0x32, 0x10],
      ],
    },
    {
      depth: 8,
      entries: 4,
      indices: [0, 1, 2, 3, 2, 1],
      packed: [
        [0, 1, 2],
        [3, 2, 1],
      ],
    },
  ];
  for (const { depth, entries, indices, packed } of images) {
    const bytes = png(
      ihdr(3, 2, depth, 3),
      chunk('PLTE', palette.slice(0, entries * 3)),
      chunk('tRNS', [0, 128]),
      chunk('IDAT', deflateRows(packed.map((row) => [0, ...row]))),
    );
    assert.deepEqual(
      decodePng(bytes).pixels,
      new Uint8Array(indices.flatMap((i) => rgba[i] ?? [])),
      `depth ${depth}`,
    );
  }
});

test('refuses a zero or oversized dimension before inflating', () => {
  // The image data is not even zlib, so only a check before inflating names the dimensions.
  const garbage = chunk('IDAT', [1, 2, 3]);
  for (const [width, height] of [
    [0, 1],
    [1, 0],
    [4097, 4096],
    [4096, 4097],
    [2 ** 31, 2 ** 31],
  ] as const) {
    assert.throws(
      () => decodePng(png(ihdr(width, height, 8, 6), garbage)),
      /dimensions/,
      `${width} × ${height}`,
    );
  }
});

test('refuses short, excess or corrupt image data', () => {
  const header = ihdr(2, 2, 8, 0);
  const cases = {
    short: chunk('IDAT', deflateRows([[0, 1, 2]])),
    excess: chunk('IDAT', deflateRows([[0, 1, 2], [0, 3, 4], [0]])),
    'not zlib': chunk('IDAT', [1, 2, 3, 4]),
    truncated: chunk(
      'IDAT',
      deflateRows([
        [0, 1, 2],
        [0, 3, 4],
      ]).subarray(0, 6),
    ),
    'bad filter': chunk(
      'IDAT',
      deflateRows([
        [5, 1, 2],
        [0, 3, 4],
      ]),
    ),
  };
  for (const [name, data] of Object.entries(cases)) {
    assert.throws(
      () => decodePng(png(header, data)),
      /image data|filter/,
      name,
    );
  }

  const outsidePalette = png(
    ihdr(1, 1, 8, 3),
    chunk('PLTE', [1, 2, 3]),
    chunk('IDAT', deflateRows([[0, 1]])),
  );
  assert.throws(() => decodePng(outsidePalette), /palette index 1/);
});

test('refuses 16-bit, interlaced and other unsupported forms with an error naming the form', () => {
  const data = chunk('IDAT', deflateRows([[0, 0, 0]]));
  assert.throws(() => decodePng(png(ihdr(1, 1, 16, 6), data)), /16-bit/);
  assert.throws(() => decodePng(png(ihdr(1, 1, 8, 6, 1), data)), /interlaced/);
  assert.throws(
    () => decodePng(png(ihdr(1, 1, 4, 2), data)),
    /4-bit colour type 2/,
  );
  assert.throws(
    () =>
      decodePng(
        png(chunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 1, 0, 0]), data),
      ),
    /compression method 1/,
  );
  assert.throws(
    () =>
      decodePng(
        png(chunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 1, 0]), data),
      ),
    /filter method 1/,
  );
  assert.throws(
    () => decodePng(png(ihdr(1, 1, 8, 6), chunk('ABCD'), data)),
    /critical chunk ABCD/,
  );
});

test('refuses a malformed file structure', () => {
  const header = ihdr(1, 1, 8, 0);
  const data = chunk('IDAT', deflateRows([[0, 7]]));
  const valid = png(header, data);
  assert.equal(decodePng(valid).width, 1);

  assert.throws(() => decodePng(valid.subarray(1)), /Not a PNG/);
  assert.throws(
    () => decodePng(valid.subarray(0, valid.length - 1)),
    /truncated/,
  );
  assert.throws(() => decodePng(new Uint8Array([...valid, 0])), /after IEND/);
  assert.throws(() => decodePng(png(data, header)), /IHDR/);
  assert.throws(() => decodePng(png(ihdr(1, 1, 8, 3), data)), /PLTE/);
});

test('reverses all five filter types', () => {
  // The same 4 × 2 grey image under each filter. Paeth's second row picks a (on a tie with c),
  // then b (on a tie with c), then c, so it pins the order the specification fixes.
  const filtered = {
    none: [
      [0, 50, 60, 40, 35],
      [0, 30, 70, 45, 48],
    ],
    sub: [
      [1, 50, 10, 236, 251],
      [1, 30, 40, 231, 3],
    ],
    up: [
      [2, 50, 60, 40, 35],
      [2, 236, 10, 5, 13],
    ],
    average: [
      [3, 50, 35, 10, 15],
      [3, 5, 25, 246, 8],
    ],
    paeth: [
      [4, 50, 10, 236, 251],
      [4, 236, 40, 5, 8],
    ],
  };
  for (const [name, rows] of Object.entries(filtered)) {
    assert.deepEqual(
      decodePng(png(ihdr(4, 2, 8, 0), chunk('IDAT', deflateRows(rows)))).pixels,
      grey(50, 60, 40, 35, 30, 70, 45, 48),
      name,
    );
  }
});

const image = {
  width: 3,
  height: 2,
  pixels: new Uint8Array([
    255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0, 1, 2, 3, 4, 250, 251, 252,
    253, 9, 9, 9, 255,
  ]),
};

test('encodes an image that decodes to the same pixels, with the same bytes every time', () => {
  const bytes = encodePng(image);

  assert.deepEqual(decodePng(bytes), image);
  assert.deepEqual(encodePng(image), bytes);
});

test('encodes RGBA8 with valid CRCs and zlib data', () => {
  const bytes = Buffer.from(encodePng(image));
  const chunks: { type: string; data: Buffer }[] = [];
  for (let at = SIGNATURE.length; at < bytes.length;) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString('latin1', at + 4, at + 8);
    assert.equal(
      bytes.readUInt32BE(at + 8 + length),
      crc32(bytes.subarray(at + 4, at + 8 + length)),
      type,
    );
    chunks.push({ type, data: bytes.subarray(at + 8, at + 8 + length) });
    at += 12 + length;
  }

  assert.deepEqual(
    chunks.map(({ type }) => type),
    ['IHDR', 'IDAT', 'IEND'],
  );
  const [header, data] = chunks;
  assert(header && data);
  assert.deepEqual([...header.data.subarray(8)], [8, 6, 0, 0, 0]);
  // Node's inflate checks the Adler-32 that fflate's own inflate skips.
  assert.equal(inflateSync(data.data).length, (3 * 4 + 1) * 2);
});
