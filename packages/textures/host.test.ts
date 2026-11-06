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
import { QUALIFIED_RENDERER_IMAGE } from '../importer/src/manifest.ts';
import { runAssets, type Docker } from './host.ts';

/**
 * Writes what a successful `asset-export` build leaves at its `--output` destination:
 * one generated icon whose file name is `icon`, and the notices index.
 */
async function fakeExport(args: string[], icon = 'current.png'): Promise<void> {
  const output = args[args.indexOf('--output') + 1];
  assert(output);
  assert(output.startsWith('type=local,dest='));
  const destination = output.slice('type=local,dest='.length);
  for (const dir of ['generated-icons', 'asset-notices'])
    await mkdir(join(destination, dir), { recursive: true });
  await writeFile(join(destination, 'generated-icons', icon), icon);
  await writeFile(join(destination, 'asset-notices/index.txt'), 'notices');
}

test('cold renderer builds use a container exporter before loading into the daemon', async () => {
  const root = await mkdtemp(join(tmpdir(), 'emerald cold renderer '));
  try {
    const calls: string[][] = [];
    let loaded = false;
    let exported = false;
    const docker: Docker = async (args) => {
      calls.push(args);
      if (args[0] === 'context') return 'default';
      if (args[0] === 'image') {
        if (!loaded) throw new Error('No such image.');
        return `sha256:${QUALIFIED_RENDERER_IMAGE.configurationSha256}`;
      }
      if (args[0] === 'load') loaded = true;
      // Both builds pass --output: the renderer exports a Docker archive, the icons a directory.
      if (args.some((arg) => arg.startsWith('type=docker'))) {
        const created = calls.find((call) => call.includes('create'));
        assert(created);
        assert(created.includes('docker-container'));
        assert.equal(
          args[args.indexOf('--builder') + 1],
          created[created.indexOf('--name') + 1],
        );
        assert(args.some((arg) => arg.includes('rewrite-timestamp=true')));
        assert(args.some((arg) => arg.includes('oci-mediatypes=false')));
      }
      if (args.includes('asset-export')) {
        assert(loaded);
        assert.equal(args[args.indexOf('--builder') + 1], 'default');
        await fakeExport(args);
        exported = true;
      }
      return '';
    };
    await runAssets(['textures', '--out', join(root, 'public')], root, docker);
    const created = calls.find((call) => call.includes('create'));
    assert(created);
    const name = created[created.indexOf('--name') + 1];
    assert(name);
    assert(calls.some((args) => args.includes('rm') && args.includes(name)));
    assert(loaded);
    assert(exported);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('the asset command verifies its builder and replaces only owned public directories after successful export', async () => {
  const root = await mkdtemp(join(tmpdir(), 'emerald asset host '));
  try {
    const publicRoot = join(root, 'web public');
    await mkdir(join(publicRoot, 'generated-icons'), { recursive: true });
    await writeFile(join(publicRoot, 'generated-icons/stale.png'), 'stale');
    await writeFile(join(publicRoot, 'favicon.svg'), 'original');
    await mkdir(join(publicRoot, 'textures'));
    await writeFile(join(publicRoot, 'textures/legacy.png'), 'legacy');
    const calls: string[][] = [];
    const docker: Docker = async (args) => {
      calls.push(args);
      if (args[0] === 'context') return 'default';
      if (args[0] === 'image')
        return `sha256:${QUALIFIED_RENDERER_IMAGE.configurationSha256}\n`;
      if (args.includes('asset-export')) await fakeExport(args);
      return '';
    };
    await runAssets(['textures', '--out', publicRoot], root, docker);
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
    assert(calls.some((args) => args.includes('asset-export')));
    await assert.rejects(
      runAssets(['textures', '--out', publicRoot], root, async (args) => {
        if (args[0] === 'context') return 'default';
        if (args[0] === 'image') return `sha256:${'0'.repeat(64)}`;
        return '';
      }),
      /identity/,
    );
    assert.deepEqual(await readdir(join(publicRoot, 'generated-icons')), [
      'current.png',
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('failed partial installation restores the retired textures and existing images, and old output destinations fail before Docker', async () => {
  const root = await mkdtemp(join(tmpdir(), 'emerald asset rollback '));
  try {
    const publicRoot = join(root, 'public');
    for (const name of ['textures', 'generated-icons', 'unrelated'])
      await mkdir(join(publicRoot, name), { recursive: true });
    await writeFile(join(publicRoot, 'textures/legacy.png'), 'old texture');
    await writeFile(join(publicRoot, 'generated-icons/old.png'), 'old image');
    await writeFile(join(publicRoot, 'unrelated/keep.txt'), 'keep');
    await writeFile(join(publicRoot, 'asset-notices'), 'blocks installation');
    const docker: Docker = async (args) => {
      if (args[0] === 'context') return 'default';
      if (args[0] === 'image')
        return `sha256:${QUALIFIED_RENDERER_IMAGE.configurationSha256}`;
      await fakeExport(args, 'new.png');
      return '';
    };
    await assert.rejects(
      runAssets(['textures', '--out', publicRoot], root, docker),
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
      runAssets(
        ['textures', '--out', join(publicRoot, 'textures')],
        root,
        async () => {
          throw new Error('Docker must not run.');
        },
      ),
      /public asset root/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
