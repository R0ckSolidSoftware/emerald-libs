import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  mkdtemp,
  readFile,
  rename,
  rm,
  lstat,
  copyFile,
  mkdir,
} from 'node:fs/promises';
import { dirname, join, basename, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  QUALIFIED_RENDERER,
  QUALIFIED_RENDERER_IMAGE,
} from '../importer/src/manifest.ts';
import { absent, managedPath, managedRoot } from './assets.ts';

export type Docker = (args: string[], capture?: boolean) => Promise<string>;

/** Keeps Docker arguments separate from the shell on Windows and Linux. */
async function execute(args: string[], capture = false): Promise<string> {
  return new Promise((accept, reject) => {
    const child = spawn('docker', args, {
      stdio: ['ignore', capture ? 'pipe' : 'inherit', 'inherit'],
    });
    let output = '';
    child.stdout?.on('data', (bytes: Buffer) => {
      output += bytes.toString();
    });
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0
        ? accept(output)
        : reject(new Error(`Docker failed (${code}).`)),
    );
  });
}

/** Loads a normalized native artifact only when this machine lacks the qualified image. */
async function ensureRenderer(
  root: string,
  work: string,
  daemonBuilder: string,
  docker: Docker,
): Promise<string> {
  const tag = `emerald-icon-renderer:${QUALIFIED_RENDERER.imageSha256}`;
  let actual = await docker(
    ['image', 'inspect', tag, '--format', '{{.Id}}'],
    true,
  ).catch(() => undefined);
  if (actual === undefined) {
    const archive = join(work, 'renderer.tar');
    // Classic Docker cannot export a timestamp-normalized archive with its daemon driver.
    const exporter = `emerald-renderer-${randomUUID()}`;
    await docker([
      'buildx',
      'create',
      '--name',
      exporter,
      '--driver',
      'docker-container',
      daemonBuilder,
    ]);
    try {
      await docker([
        'buildx',
        'build',
        '--builder',
        exporter,
        '--platform',
        'linux/amd64',
        '--build-arg',
        'SOURCE_DATE_EPOCH=1757289600',
        '--provenance=false',
        '--output',
        `type=docker,dest=${archive},rewrite-timestamp=true,oci-mediatypes=false`,
        '--tag',
        tag,
        '--file',
        join(root, 'packages/textures/renderer.Dockerfile'),
        join(root, 'packages/textures'),
      ]);
    } finally {
      await docker(['buildx', 'rm', exporter]);
    }
    await docker(['load', '--input', archive]);
    actual = await docker(
      ['image', 'inspect', tag, '--format', '{{.Id}}'],
      true,
    );
  }
  if (
    !Object.values(QUALIFIED_RENDERER_IMAGE).some(
      (digest) => actual.trim() === `sha256:${digest}`,
    )
  )
    throw new Error(
      'Native renderer image identity does not match its qualified pin.',
    );
  return tag;
}

/** Replaces only pipeline-owned directories, rolling back an interrupted installation. */
async function installPublicAssets(
  exportRoot: string,
  publicRoot: string,
  work: string,
): Promise<void> {
  const changes: {
    destination: string;
    backup: string;
    existed: boolean;
    installed: boolean;
  }[] = [];
  try {
    for (const [source, target] of [
      ['textures', 'textures'],
      ['generated-icons', 'generated-icons'],
      ['asset-notices', 'asset-notices'],
    ] as const) {
      const destination = await managedPath(publicRoot, target);
      const backup = join(work, `previous-${source}`);
      const info = await lstat(destination).catch((error) => {
        if (absent(error)) return undefined;
        throw error;
      });
      if (info && !info.isDirectory())
        throw new Error(
          `Asset destination is not a directory: ${destination}.`,
        );
      const change = { destination, backup, existed: false, installed: false };
      changes.push(change);
      if (info) {
        await rename(destination, backup);
        change.existed = true;
      }
      if (source !== 'textures') {
        await rename(join(exportRoot, source), destination);
        change.installed = true;
      }
    }
  } catch (error) {
    for (const change of changes.reverse()) {
      if (change.installed)
        await rename(
          change.destination,
          join(work, `failed-${basename(change.destination)}`),
        );
      if (change.existed) await rename(change.backup, change.destination);
    }
    throw error;
  }
}

/** Runs the supported Docker build entry point from a selected repository. */
export async function runAssets(
  args: string[],
  root: string,
  docker: Docker = execute,
): Promise<void> {
  const [command, ...options] = args;
  if (command !== 'textures' && command !== 'image')
    throw new Error('Use textures or image.');
  if (command === 'image') {
    for (const [index, arg] of options.entries()) {
      if (
        ['--builder', '--file', '-f', '--target', '--build-context'].includes(
          arg.split('=')[0] ?? '',
        ) ||
        /(?:^|=)(RENDERER_IMAGE|EMERALD_RENDERER_IMAGE)=/.test(arg)
      )
        throw new Error(
          'The image command owns its builder, Dockerfile, asset target and renderer pins.',
        );
      if (
        (arg === '--platform' && options[index + 1] !== 'linux/amd64') ||
        (arg.startsWith('--platform=') && arg !== '--platform=linux/amd64')
      )
        throw new Error(
          'The qualified renderer requires platform linux/amd64.',
        );
    }
  }
  const parsed =
    command === 'textures'
      ? parseArgs({
          args: options,
          options: {
            out: {
              type: 'string',
              default: join(root, 'public'),
            },
            jar: { type: 'string' },
          },
        }).values
      : undefined;
  const publicOut = resolve(parsed?.out ?? join(root, 'public'));
  if (
    ['textures', 'generated-icons', 'asset-notices', '', '.'].includes(
      basename(publicOut),
    ) ||
    dirname(publicOut) === publicOut
  )
    throw new Error(
      'Choose the public asset root for --out, such as public, rather than a textures directory.',
    );
  const publicRoot = await managedRoot(publicOut);
  const work = await mkdtemp(join(publicRoot, '.emerald-assets-'));
  let preserveWork = false;
  try {
    const daemonBuilder = (await docker(['context', 'show'], true)).trim();
    if (!daemonBuilder)
      throw new Error('Docker did not report its current context.');
    const image = await ensureRenderer(root, work, daemonBuilder, docker);
    const seed = join(work, 'seed');
    await mkdir(seed);
    if (parsed?.jar) {
      const jar = resolve(parsed.jar);
      const info = await lstat(jar);
      if (!info.isFile() || info.size > 64 * 1024 * 1024)
        throw new Error('The jar seed must be a bounded regular file.');
      await copyFile(jar, join(seed, 'client.jar'));
    }
    const common = [
      'buildx',
      'build',
      '--builder',
      daemonBuilder,
      '--build-arg',
      `RENDERER_IMAGE=${image}`,
      '--build-arg',
      `EMERALD_RENDERER_IMAGE=${QUALIFIED_RENDERER.imageSha256}`,
      '--build-context',
      `minecraft-seed=${seed}`,
    ];
    if (command === 'image') {
      await docker([...common, ...options, root]);
      return;
    }
    const output = join(work, 'export');
    await docker([
      ...common,
      '--platform',
      'linux/amd64',
      '--target',
      'asset-export',
      '--build-arg',
      `ASSET_RUN=${randomUUID()}`,
      '--output',
      `type=local,dest=${output}`,
      root,
    ]);
    // A successful Docker target exports exactly these complete public directories.
    for (const name of ['generated-icons', 'asset-notices']) {
      const info = await lstat(await managedPath(output, name));
      if (!info.isDirectory())
        throw new Error(`Missing exported asset directory: ${name}.`);
    }
    await readFile(join(output, 'asset-notices/index.txt'));
    try {
      await installPublicAssets(output, publicRoot, work);
    } catch (error) {
      preserveWork = true;
      throw new Error(
        `Asset installation failed. Recovery files remain in ${work}.`,
        { cause: error },
      );
    }
    console.log(
      `Installed checked icons and notices; retired legacy textures in ${publicRoot}.`,
    );
  } finally {
    if (!preserveWork) await rm(work, { recursive: true, force: true });
  }
}
