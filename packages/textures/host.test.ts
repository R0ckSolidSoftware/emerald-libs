import assert from 'node:assert/strict';
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, parse } from 'node:path';
import { test } from 'node:test';
import type { ExportLocations } from './export.ts';
import { runAssets } from './host.ts';
import type { Exporter } from './host.ts';
import { encodePng } from './png.ts';

/**
 * An exporter that writes what a successful export leaves in its output root: one
 * generated icon whose file name is `icon`, and the notices index.
 */
function fakeExport(icon = 'current.png'): Exporter {
  return async ({ outputRoot }: ExportLocations) => {
    for (const dir of ['generated-icons', 'asset-notices']) {
      await mkdir(join(outputRoot, dir), { recursive: true });
    }
    await writeFile(join(outputRoot, 'generated-icons', icon), icon);
    await writeFile(join(outputRoot, 'asset-notices/index.txt'), 'notices');
    return {
      generated: 1,
      reused: 0,
      pngs: 1,
      glyphs: 0,
      remoteHeadsSkipped: 0,
    };
  };
}

test('the asset command reads the committed data and replaces only owned public directories after a successful export', async () => {
  const root = await mkdtemp(join(tmpdir(), 'emerald asset host '));
  try {
    const publicRoot = join(root, 'web public');
    await mkdir(join(publicRoot, 'generated-icons'), { recursive: true });
    await writeFile(join(publicRoot, 'generated-icons/stale.png'), 'stale');
    await writeFile(join(publicRoot, 'favicon.svg'), 'original');
    // A textures directory belongs to the caller, so the install must leave it alone.
    await mkdir(join(publicRoot, 'textures'));
    await writeFile(join(publicRoot, 'textures/keep.png'), 'theirs');
    const calls: ExportLocations[] = [];
    const exporter = fakeExport();
    await runAssets(['--out', publicRoot], root, async (locations) => {
      calls.push(locations);
      return exporter(locations);
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.dataDirectory, join(root, 'packages/core/data'));
    assert.equal(
      await readFile(join(publicRoot, 'favicon.svg'), 'utf8'),
      'original',
    );
    assert.equal(
      await readFile(join(publicRoot, 'textures/keep.png'), 'utf8'),
      'theirs',
    );
    assert.deepEqual(await readdir(join(publicRoot, 'generated-icons')), [
      'current.png',
    ]);
    assert.equal(
      await readFile(join(publicRoot, 'asset-notices/index.txt'), 'utf8'),
      'notices',
    );
    // Nothing of the run's work directory stays behind.
    assert.deepEqual((await readdir(publicRoot)).sort(), [
      'asset-notices',
      'favicon.svg',
      'generated-icons',
      'textures',
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('--record writes the golden list and --check refuses an export that differs from it before installing', async () => {
  const root = await mkdtemp(join(tmpdir(), 'emerald asset golden '));
  try {
    const publicRoot = join(root, 'public');
    await mkdir(join(root, 'packages/textures'), { recursive: true });
    /** Exports one 1 × 1 PNG whose red sample is `red`. */
    const exporter =
      (red: number): Exporter =>
      async (locations) => {
        const result = await fakeExport()(locations);
        await writeFile(
          join(locations.outputRoot, 'generated-icons/current.png'),
          encodePng({
            width: 1,
            height: 1,
            pixels: Uint8Array.of(red, 0, 0, 255),
          }),
        );
        return result;
      };
    await runAssets(['--out', publicRoot, '--record'], root, exporter(0));
    await runAssets(['--out', publicRoot, '--check'], root, exporter(0));
    await rm(publicRoot, { recursive: true });
    await assert.rejects(
      runAssets(['--out', publicRoot, '--check'], root, exporter(1)),
      /changed: current\.png/,
    );
    await assert.rejects(readdir(join(publicRoot, 'generated-icons')), {
      code: 'ENOENT',
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('failed partial installation restores existing images, and owned or root output destinations fail before export', async () => {
  const root = await mkdtemp(join(tmpdir(), 'emerald asset rollback '));
  try {
    const publicRoot = join(root, 'public');
    for (const name of ['generated-icons', 'unrelated']) {
      await mkdir(join(publicRoot, name), { recursive: true });
    }
    await writeFile(join(publicRoot, 'generated-icons/old.png'), 'old image');
    await writeFile(join(publicRoot, 'unrelated/keep.txt'), 'keep');
    await writeFile(join(publicRoot, 'asset-notices'), 'blocks installation');
    await assert.rejects(
      runAssets(['--out', publicRoot], root, fakeExport('new.png')),
      /installation failed/,
    );
    assert.deepEqual(await readdir(join(publicRoot, 'generated-icons')), [
      'old.png',
    ]);
    assert.equal(
      await readFile(join(publicRoot, 'unrelated/keep.txt'), 'utf8'),
      'keep',
    );
    for (const out of [
      join(publicRoot, 'generated-icons'),
      parse(publicRoot).root,
    ]) {
      await assert.rejects(
        runAssets(['--out', out], root, async () => {
          throw new Error('The export must not run.');
        }),
        /public asset root/,
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
