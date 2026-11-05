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
import { QUALIFIED_RENDERER } from '../importer/src/manifest.ts';
import { runAssets, type Docker } from './host.ts';

test('cold renderer builds use a container exporter before loading into the daemon', async () => {
  const root = await mkdtemp(join(tmpdir(), 'emerald cold renderer '));
  try {
    const calls: string[][] = [];
    let loaded = false;
    const docker: Docker = async (args) => {
      calls.push(args);
      if (args[0] === 'context') return 'default';
      if (args[0] === 'image') {
        if (!loaded) throw new Error('No such image.');
        return `sha256:${QUALIFIED_RENDERER.imageSha256}`;
      }
      if (args[0] === 'load') loaded = true;
      if (args.includes('build') && args.includes('--output')) {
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
      if (loaded && args.includes('build') && !args.includes('--output'))
        assert.equal(args[args.indexOf('--builder') + 1], 'default');
      return '';
    };
    await runAssets(['image', '--load', '--tag', 'emerald:cold'], root, docker);
    const created = calls.find((call) => call.includes('create'));
    assert(created);
    const name = created[created.indexOf('--name') + 1];
    assert(name);
    assert(calls.some((args) => args.includes('rm') && args.includes(name)));
    assert(loaded);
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
        return `sha256:${QUALIFIED_RENDERER.imageSha256}\n`;
      if (args.includes('asset-export')) {
        const output = args[args.indexOf('--output') + 1];
        assert(output);
        assert(output.startsWith('type=local,dest='));
        const destination = output.slice('type=local,dest='.length);
        for (const dir of ['generated-icons', 'asset-notices'])
          await mkdir(join(destination, dir), { recursive: true });
        await writeFile(
          join(destination, 'generated-icons/current.png'),
          'current',
        );
        await writeFile(
          join(destination, 'asset-notices/index.txt'),
          'notices',
        );
      }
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

test('image builds retain release arguments, reject owned arguments and an unqualified platform, and propagate child failures', async () => {
  const root = await mkdtemp(join(tmpdir(), 'emerald image host '));
  try {
    let built = false;
    const docker: Docker = async (args) => {
      if (args[0] === 'context') return 'default';
      if (args[0] === 'image')
        return `sha256:${QUALIFIED_RENDERER.imageSha256}`;
      built = true;
      return '';
    };
    for (const owned of [
      ['--target', 'app'],
      ['--file=Other.Dockerfile'],
      ['--build-arg', 'RENDERER_IMAGE=unqualified'],
    ])
      await assert.rejects(
        runAssets(['image', ...owned], root, docker),
        /owns its builder/,
      );
    await assert.rejects(
      runAssets(['image', '--platform', 'linux/arm64'], root, docker),
      /platform/,
    );
    assert.equal(built, false);
    await assert.rejects(
      runAssets(
        [
          'image',
          '--tag',
          'emerald:test',
          '--platform=linux/amd64',
          '--build-arg',
          'APP_VERSION=0.1.7',
          '--label',
          'org.opencontainers.image.revision=example',
        ],
        root,
        async (args) => {
          if (args[0] === 'context') return 'default';
          if (args[0] === 'image')
            return `sha256:${QUALIFIED_RENDERER.imageSha256}`;
          assert(args.includes('emerald:test'));
          assert(args.includes('APP_VERSION=0.1.7'));
          assert(args.includes('org.opencontainers.image.revision=example'));
          throw new Error('Injected child failure.');
        },
      ),
      /Injected child failure/,
    );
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
        return `sha256:${QUALIFIED_RENDERER.imageSha256}`;
      const output = args[args.indexOf('--output') + 1];
      assert(output);
      assert(output.startsWith('type=local,dest='));
      const destination = output.slice('type=local,dest='.length);
      for (const name of ['generated-icons', 'asset-notices'])
        await mkdir(join(destination, name), { recursive: true });
      await writeFile(
        join(destination, 'generated-icons/new.png'),
        'new image',
      );
      await writeFile(
        join(destination, 'asset-notices/index.txt'),
        'new notices',
      );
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
