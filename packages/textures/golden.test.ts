import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { checkGolden, recordGolden } from './golden.ts';
import { encodePng } from './png.ts';

/** Writes a 2 × 1 PNG whose first red sample is `red` into `directory` as `file`. */
async function writeIcon(directory: string, file: string, red = 0) {
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, file),
    encodePng({
      width: 2,
      height: 1,
      pixels: Uint8Array.of(red, 1, 2, 255, 3, 4, 5, 255),
    }),
  );
}

/** Runs `body` with a fresh temporary root, removed afterwards. */
async function inTemporary(body: (root: string) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'emerald-golden-'));
  try {
    await body(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('the check names every changed, missing and extra file', () =>
  inTemporary(async (root) => {
    const icons = join(root, 'icons');
    const list = join(root, 'golden.txt');
    for (const file of ['changed.png', 'missing.png', 'same.png']) {
      await writeIcon(icons, file);
    }
    await recordGolden(icons, list);
    await checkGolden(icons, list);

    await rm(join(icons, 'missing.png'));
    await writeIcon(icons, 'changed.png', 9);
    await writeIcon(icons, 'extra.png');
    const check = expect(checkGolden(icons, list)).rejects;
    await check.toThrow(/changed: changed\.png/);
    await check.toThrow(/missing: missing\.png/);
    await check.toThrow(/extra: extra\.png/);
    await check.not.toThrow(/same\.png/);
  }));

test('re-recording accepts renamed files but refuses new pixels under a kept name', () =>
  inTemporary(async (root) => {
    const icons = join(root, 'icons');
    const list = join(root, 'golden.txt');
    // Glyph ids hash no renderer revision, so a renderer bump never renames them.
    const glyph = `${'a'.repeat(64)}-glyph.png`;
    for (const file of ['kept.png', 'old.png', glyph]) {
      await writeIcon(icons, file);
    }
    await recordGolden(icons, list);
    const recorded = await readFile(list, 'utf8');
    await recordGolden(icons, list);
    expect(await readFile(list, 'utf8')).toBe(recorded);

    await rm(join(icons, 'old.png'));
    await writeIcon(icons, 'new.png', 9);
    await recordGolden(icons, list);
    await checkGolden(icons, list);

    await writeIcon(icons, 'kept.png', 9);
    await writeIcon(icons, glyph, 9);
    const record = expect(recordGolden(icons, list)).rejects;
    await record.toThrow(/kept\.png/);
    await record.toThrow(glyph);
    await expect(checkGolden(icons, list)).rejects.toThrow(
      /changed: kept\.png/,
    );
  }));
