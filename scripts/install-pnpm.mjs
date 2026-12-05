import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// Every workflow installs this immutable pnpm release with
// `node scripts/install-pnpm.mjs <directory>`, then puts the directory on PATH. The Corepack
// bundled with the pinned Node can't launch pnpm's native releases. Each asset is pinned by
// the SHA-256 GitHub publishes for it.
const version = '12.7.0';
const releases = {
  'linux-x64': {
    asset: 'pnpm-linux-x64.tar.gz',
    sha256: '68190c7d289efecd66ff088c93b9c5ec361989e8194239e004bd905403d3d3e5',
  },
  'linux-arm64': {
    asset: 'pnpm-linux-arm64.tar.gz',
    sha256: 'db39a3fc7969dcf3398ebf2f2090c62ba732e5a9887b96147a97134a1a779088',
  },
  'win32-x64': {
    asset: 'pnpm-win32-x64.zip',
    sha256: '40b9a24d55c7e839aa5fc8e814e995a1eb1778fc65f2f19cfa1c6f573a926944',
  },
};
const release = releases[`${process.platform}-${process.arch}`];
if (!release || !process.argv[2]) {
  throw new Error(
    `pnpm bootstrap requires ${Object.keys(releases).join(', ')} and an install directory.`,
  );
}
const windows = process.platform === 'win32';

const response = await fetch(
  `https://github.com/pnpm/pnpm/releases/download/v${version}/${release.asset}`,
  { signal: AbortSignal.timeout(120_000) },
);
if (!response.ok || !response.body) {
  throw new Error(`pnpm download failed: HTTP ${response.status}.`);
}
const chunks = [];
let bytes = 0;
for await (const chunk of response.body) {
  bytes += chunk.byteLength;
  if (bytes > 32 * 1024 * 1024) {
    throw new Error('pnpm archive exceeds 32 MiB.');
  }
  chunks.push(chunk);
}
const archive = Buffer.concat(chunks);
if (createHash('sha256').update(archive).digest('hex') !== release.sha256) {
  throw new Error('pnpm archive digest mismatch.');
}

const temporary = await mkdtemp(join(tmpdir(), 'emerald-pnpm-'));
try {
  const file = join(temporary, release.asset);
  const destination = resolve(process.argv[2]);
  await writeFile(file, archive);
  await mkdir(destination, { recursive: true });
  // Windows' own bsdtar reads the zip; a Git Bash step would otherwise find GNU tar first,
  // which can't. Both tars detect the gzip of the Linux archives themselves.
  const tar = windows
    ? join(
        process.env.SystemRoot ?? String.raw`C:\Windows`,
        'System32',
        'tar.exe',
      )
    : 'tar';
  execFileSync(tar, ['-xf', file, '-C', destination]);
  const installed = execFileSync(
    join(destination, windows ? 'pnpm.exe' : 'pnpm'),
    ['--version'],
    { encoding: 'utf8' },
  ).trim();
  if (installed !== version) {
    throw new Error('Unexpected pnpm executable version.');
  }
  console.log(`Installed pnpm ${installed}.`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
