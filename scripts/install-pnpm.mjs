import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// Every workflow installs this immutable Linux/amd64 pnpm release. The Corepack bundled
// with the pinned Node can't launch pnpm's native releases.
const url =
  'https://github.com/pnpm/pnpm/releases/download/v12.7.0/pnpm-linux-x64.tar.gz';
const sha256 =
  '68190c7d289efecd66ff088c93b9c5ec361989e8194239e004bd905403d3d3e5';
if (process.platform !== 'linux' || process.arch !== 'x64' || !process.argv[2])
  throw new Error(
    'pnpm bootstrap requires Linux/amd64 and an install directory.',
  );

const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
if (!response.ok || !response.body)
  throw new Error(`pnpm download failed: HTTP ${response.status}.`);
const chunks = [];
let bytes = 0;
for await (const chunk of response.body) {
  bytes += chunk.byteLength;
  if (bytes > 32 * 1024 * 1024) throw new Error('pnpm archive exceeds 32 MiB.');
  chunks.push(chunk);
}
const archive = Buffer.concat(chunks);
if (createHash('sha256').update(archive).digest('hex') !== sha256)
  throw new Error('pnpm archive digest mismatch.');

const temporary = await mkdtemp(join(tmpdir(), 'emerald-pnpm-'));
try {
  const file = join(temporary, 'pnpm.tar.gz');
  const destination = resolve(process.argv[2]);
  await writeFile(file, archive);
  await mkdir(destination, { recursive: true });
  execFileSync('tar', ['-xzf', file, '-C', destination]);
  const version = execFileSync(join(destination, 'pnpm'), ['--version'], {
    encoding: 'utf8',
  }).trim();
  if (version !== '12.7.0')
    throw new Error('Unexpected pnpm executable version.');
  console.log(`Installed pnpm ${version}.`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
