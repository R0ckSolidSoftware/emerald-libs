import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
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
    await assert.rejects(checkGolden(icons, list), (error: Error) => {
      assert.match(error.message, /changed: changed\.png/);
      assert.match(error.message, /missing: missing\.png/);
      assert.match(error.message, /extra: extra\.png/);
      assert.doesNotMatch(error.message, /same\.png/);
      return true;
    });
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
    assert.equal(await readFile(list, 'utf8'), recorded);

    await rm(join(icons, 'old.png'));
    await writeIcon(icons, 'new.png', 9);
    await recordGolden(icons, list);
    await checkGolden(icons, list);

    await writeIcon(icons, 'kept.png', 9);
    await writeIcon(icons, glyph, 9);
    await assert.rejects(recordGolden(icons, list), (error: Error) => {
      assert.match(error.message, /kept\.png/);
      assert.match(error.message, new RegExp(glyph));
      return true;
    });
    await assert.rejects(checkGolden(icons, list), /changed: kept\.png/);
  }));
