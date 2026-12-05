import { unzlibSync, zlibSync } from 'fflate';

// Typed-array reads use `!` where the header has already fixed the bounds that keep the index in
// range, or, for the CRC table, where `& 0xff` does; `noUncheckedIndexedAccess` cannot see either.

/** RGBA8 pixels, row by row with straight alpha, plus the image's size. */
export type DecodedImage = {
  width: number;
  height: number;
  pixels: Uint8Array;
};

type Header = {
  width: number;
  height: number;
  depth: number;
  colorType: number;
};

/** The chunks a decode needs, read from a PNG file. */
type Chunks = {
  header: Header;
  /** Empty when the file has no `PLTE` chunk. */
  palette: Uint8Array;
  transparency: Uint8Array | undefined;
  data: Uint8Array[];
};

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
/** Samples per pixel and the supported bit depths of each supported colour type. */
const FORMS: Record<number, { channels: number; depths: readonly number[] }> = {
  0: { channels: 1, depths: [1, 2, 4, 8] },
  2: { channels: 3, depths: [8] },
  3: { channels: 1, depths: [1, 2, 4, 8] },
  4: { channels: 2, depths: [8] },
  6: { channels: 4, depths: [8] },
};
const MAX_PIXELS = 4096 * 4096;

/**
 * Decodes a PNG to RGBA8. It accepts colour types 0, 2, 3, 4 and 6 at 8 bits, and grey and
 * palette images at 1, 2 and 4 bits too, without interlacing. It checks the dimensions before
 * allocating, ignores ancillary chunks and CRCs, and throws on anything else.
 */
export function decodePng(bytes: Uint8Array): DecodedImage {
  const { header, palette, transparency, data } = readChunks(bytes);
  const { width, height, depth, colorType } = header;
  if (colorType === 3 && palette.length === 0) {
    throw new Error('PNG has colour type 3 but no PLTE chunk.');
  }
  const bitsPerPixel = FORMS[colorType]!.channels * depth;
  const stride = Math.ceil((width * bitsPerPixel) / 8);
  const raw = inflate(concat(data), (stride + 1) * height);
  const samples = unfilter(raw, stride, height, Math.max(1, bitsPerPixel >> 3));
  return {
    width,
    height,
    pixels: expand(samples, stride, header, palette, transparency),
  };
}

/**
 * Encodes an image as an 8-bit RGBA PNG. Rows are unfiltered and compressed with `fflate`'s
 * deflate, never Node's zlib, so the same image gives the same bytes on every platform.
 */
export function encodePng({ width, height, pixels }: DecodedImage): Uint8Array {
  const stride = width * 4;
  if (pixels.length !== stride * height) {
    throw new Error(`Image pixels do not fill ${width} × ${height}.`);
  }
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw.set(
      pixels.subarray(y * stride, (y + 1) * stride),
      y * (stride + 1) + 1,
    );
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 6, 0, 0, 0], 8);
  return concat([
    new Uint8Array(SIGNATURE),
    chunk('IHDR', header),
    chunk('IDAT', zlibSync(raw)),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

/** Walks the chunks from the signature to `IEND`, keeping the ones a decode needs. */
function readChunks(bytes: Uint8Array): Chunks {
  if (SIGNATURE.some((byte, index) => bytes[index] !== byte)) {
    throw new Error('Not a PNG file.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let header: Header | undefined;
  let palette: Uint8Array = new Uint8Array(0);
  let transparency: Uint8Array | undefined;
  const data: Uint8Array[] = [];
  for (let at = SIGNATURE.length; ;) {
    if (at + 12 > bytes.length) {
      throw new Error('PNG is truncated.');
    }
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const next = at + 12 + length;
    if (next > bytes.length) {
      throw new Error('PNG is truncated.');
    }
    const body = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      header = readHeader(body);
    } else if (!header) {
      throw new Error(`PNG starts with ${type}, not IHDR.`);
    } else if (type === 'PLTE') {
      palette = body;
    } else if (type === 'tRNS') {
      transparency = body;
    } else if (type === 'IDAT') {
      data.push(body);
    } else if (type === 'IEND') {
      if (next !== bytes.length) {
        throw new Error('PNG has data after IEND.');
      }
      return { header, palette, transparency, data };
    }
    // Bit 5 of the first letter is clear (upper case) on a critical chunk.
    else if (!(type.charCodeAt(0) & 32)) {
      throw new Error(`PNG has an unknown critical chunk ${type}.`);
    }
    at = next;
  }
}

/** Reads and validates `IHDR`, refusing unsupported forms and dimensions outside the bound. */
function readHeader(body: Uint8Array): Header {
  if (body.length !== 13) {
    throw new Error('PNG has a malformed IHDR chunk.');
  }
  const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
  const width = view.getUint32(0);
  const height = view.getUint32(4);
  const [depth = 0, colorType = 0, compression, filter, interlace] =
    body.subarray(8);
  if (depth === 16) {
    throw new Error('PNG is 16-bit, which is unsupported.');
  }
  if (!FORMS[colorType]?.depths.includes(depth)) {
    throw new Error(
      `PNG is ${depth}-bit colour type ${colorType}, which is unsupported.`,
    );
  }
  if (compression) {
    throw new Error(
      `PNG uses compression method ${compression}, which is unsupported.`,
    );
  }
  if (filter) {
    throw new Error(`PNG uses filter method ${filter}, which is unsupported.`);
  }
  if (interlace) {
    throw new Error('PNG is interlaced, which is unsupported.');
  }
  if (!width || !height || width * height > MAX_PIXELS) {
    throw new Error(
      `PNG dimensions ${width} × ${height} are zero or over 4096 × 4096 pixels.`,
    );
  }
  return { width, height, depth, colorType };
}

/**
 * Inflates zlib data into exactly `expected` bytes. The output has one spare byte because
 * `fflate` stops writing, silently, when its output is full: a full spare byte means excess data.
 */
function inflate(compressed: Uint8Array, expected: number): Uint8Array {
  let raw: Uint8Array;
  try {
    raw = unzlibSync(compressed, { out: new Uint8Array(expected + 1) });
  } catch (error) {
    throw new Error('PNG image data is corrupt.', { cause: error });
  }
  if (raw.length !== expected) {
    throw new Error(
      `PNG image data is ${raw.length < expected ? 'shorter' : 'longer'} than the image.`,
    );
  }
  return raw;
}

/**
 * Reverses the per-row filters of inflated image data, which holds `height` rows of a filter byte
 * followed by `stride` bytes. `step` is the bytes per complete pixel, at least 1.
 */
function unfilter(
  raw: Uint8Array,
  stride: number,
  height: number,
  step: number,
): Uint8Array {
  const rows = new Uint8Array(stride * height);
  const blank = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = rows.subarray(y * stride, (y + 1) * stride);
    const up = y > 0 ? rows.subarray((y - 1) * stride, y * stride) : blank;
    // Left of the first whole pixel, a read is undefined and counts as 0.
    for (let x = 0; x < stride; x++) {
      row[x] =
        line[x]! +
        predict(filter, row[x - step] ?? 0, up[x]!, up[x - step] ?? 0);
    }
  }
  return rows;
}

/** The predictor of a filter type, from the bytes left (`a`), above (`b`) and above-left (`c`). */
function predict(
  filter: number | undefined,
  a: number,
  b: number,
  c: number,
): number {
  switch (filter) {
    case 0:
      return 0;
    case 1:
      return a;
    case 2:
      return b;
    case 3:
      return (a + b) >> 1;
    case 4: {
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      if (pa <= pb && pa <= pc) {
        return a;
      }
      if (pb <= pc) {
        return b;
      }
      return c;
    }
    default:
      throw new Error(`PNG image data has unknown filter type ${filter}.`);
  }
}

/**
 * Expands unfiltered rows of samples to RGBA8. Palette alpha comes from `tRNS` and is 255 past
 * its end. A grey or RGB `tRNS` key makes matching pixels transparent but keeps their colour,
 * as `sharp` did.
 */
function expand(
  samples: Uint8Array,
  stride: number,
  { width, height, depth, colorType }: Header,
  palette: Uint8Array,
  transparency: Uint8Array | undefined,
): Uint8Array {
  // A grey or RGB key holds one 16-bit sample per channel.
  const key =
    transparency && colorType !== 3
      ? Array.from(
          { length: transparency.length >> 1 },
          (_, i) => (transparency[2 * i]! << 8) | transparency[2 * i + 1]!,
        )
      : undefined;
  const scale = 255 / ((1 << depth) - 1);
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const row = samples.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      switch (colorType) {
        case 0: {
          const v = sample(row, x, depth);
          pixels.fill(v * scale, o, o + 3);
          pixels[o + 3] = v === key?.[0] ? 0 : 255;
          break;
        }
        case 2:
          pixels.set(row.subarray(x * 3, x * 3 + 3), o);
          pixels[o + 3] = key?.every((k, c) => k === row[x * 3 + c]) ? 0 : 255;
          break;
        case 3: {
          const i = sample(row, x, depth);
          if (i * 3 >= palette.length) {
            throw new Error(`PNG palette index ${i} is out of range.`);
          }
          pixels.set(palette.subarray(i * 3, i * 3 + 3), o);
          pixels[o + 3] = transparency?.[i] ?? 255;
          break;
        }
        case 4:
          pixels.fill(row[x * 2]!, o, o + 3);
          pixels[o + 3] = row[x * 2 + 1]!;
          break;
        default:
          pixels.set(row.subarray(x * 4, x * 4 + 4), o);
      }
    }
  }
  return pixels;
}

/** Reads the `index`th sample of a row, unpacking depths below 8 most significant bits first. */
function sample(row: Uint8Array, index: number, depth: number): number {
  const bit = index * depth;
  return (row[bit >> 3]! >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
}

/** Builds one chunk: its length, type, data and the CRC of type and data. */
function chunk(type: string, data: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(data.length + 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set(
    Array.from(type, (char) => char.charCodeAt(0)),
    4,
  );
  bytes.set(data, 8);
  view.setUint32(data.length + 8, crc32(bytes.subarray(4, data.length + 8)));
  return bytes;
}

/** The CRC-32 lookup table from the PNG specification's sample code. */
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xed_b8_83_20 ^ (c >>> 1) : c >>> 1;
  }
  return c >>> 0;
});

/** The CRC-32 that a PNG chunk carries over its type and data. */
function crc32(bytes: Uint8Array): number {
  const crc = bytes.reduce(
    (c, byte) => CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8),
    0xff_ff_ff_ff,
  );
  return (crc ^ 0xff_ff_ff_ff) >>> 0;
}

/** Joins byte arrays end to end. */
function concat(parts: Uint8Array[]): Uint8Array {
  const bytes = new Uint8Array(
    parts.reduce((total, part) => total + part.length, 0),
  );
  parts.reduce(
    (offset, part) => (bytes.set(part, offset), offset + part.length),
    0,
  );
  return bytes;
}
