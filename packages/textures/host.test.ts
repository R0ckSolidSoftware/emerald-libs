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
import { join } from 'node:path';
import { test } from 'node:test';
import type { ExportLocations } from './export.ts';
import { runAssets, type Exporter } from './host.ts';

/**
 * An exporter that writes what a successful export leaves in its output root: one
 * generated icon whose file name is `icon`, and the notices index.
 */
function fakeExport(icon = 'current.png'): Exporter {
  return async ({ outputRoot }: ExportLocations) => {
    for (const dir of ['generated-icons', 'asset-notices'])
      await mkdir(join(outputRoot, dir), { recursive: true });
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
    await mkdir(join(publicRoot, 'textures'));
    await writeFile(join(publicRoot, 'textures/legacy.png'), 'legacy');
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
    assert.deepEqual(await readdir(join(publicRoot, 'generated-icons')), [
      'current.png',
    ]);
    await assert.rejects(readdir(join(publicRoot, 'textures')), {
      code: 'ENOENT',
    });
    assert.equal(
      await readFile(join(publicRoot, 'asset-notices/index.txt'), 'utf8'),
      'notices',
    );
    // Nothing of the run's work directory stays behind.
    assert.deepEqual((await readdir(publicRoot)).sort(), [
      'asset-notices',
      'favicon.svg',
      'generated-icons',
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('failed partial installation restores the retired textures and existing images, and old output destinations fail before export', async () => {
  const root = await mkdtemp(join(tmpdir(), 'emerald asset rollback '));
  try {
    const publicRoot = join(root, 'public');
    for (const name of ['textures', 'generated-icons', 'unrelated'])
      await mkdir(join(publicRoot, name), { recursive: true });
    await writeFile(join(publicRoot, 'textures/legacy.png'), 'old texture');
    await writeFile(join(publicRoot, 'generated-icons/old.png'), 'old image');
    await writeFile(join(publicRoot, 'unrelated/keep.txt'), 'keep');
    await writeFile(join(publicRoot, 'asset-notices'), 'blocks installation');
    await assert.rejects(
      runAssets(['--out', publicRoot], root, fakeExport('new.png')),
      /installation failed/,
    );
    assert.equal(
      await readFile(join(publicRoot, 'textures/legacy.png'), 'utf8'),
      'old texture',
    );
    assert.deepEqual(await readdir(join(publicRoot, 'generated-icons')), [
      'old.png',
    ]);
    assert.equal(
      await readFile(join(publicRoot, 'unrelated/keep.txt'), 'utf8'),
      'keep',
    );
    await assert.rejects(
      runAssets(['--out', join(publicRoot, 'textures')], root, async () => {
        throw new Error('The export must not run.');
      }),
      /public asset root/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
