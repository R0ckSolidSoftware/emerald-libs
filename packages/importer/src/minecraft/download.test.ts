import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { cachedDownload } from './download.ts';
import type { FetchBytes } from './download.ts';

const bytes = new Uint8Array([1, 2, 3]);
const file = {
  name: 'thing.zip',
  url: 'https://example.com/thing.zip',
  sha1: createHash('sha1').update(bytes).digest('hex'),
};
const offline: FetchBytes = async () => {
  throw new Error('Network access is forbidden.');
};

let cache = '';
beforeEach(async () => {
  cache = await mkdtemp(join(tmpdir(), 'emerald-download-test-'));
});
afterEach(async () => {
  await rm(cache, { recursive: true, force: true });
});

it('downloads once, then serves the cached file without the network', async () => {
  await expect(cachedDownload(file, cache, async () => bytes)).resolves.toEqual(
    bytes,
  );
  await expect(cachedDownload(file, cache, offline)).resolves.toEqual(
    Buffer.from(bytes),
  );
  // Only the final file is left; the temporary one was renamed onto it.
  expect(await readdir(cache)).toEqual(['thing.zip']);
});

it('ignores a cached file that fails its hash and downloads it again', async () => {
  await writeFile(join(cache, file.name), new Uint8Array([9]));
  await expect(cachedDownload(file, cache, async () => bytes)).resolves.toEqual(
    bytes,
  );
  expect(await readFile(join(cache, file.name))).toEqual(Buffer.from(bytes));
});

it('refuses a download that fails its hash, naming the file, and caches nothing', async () => {
  await expect(
    cachedDownload(file, cache, async () => new Uint8Array([9])),
  ).rejects.toThrow(/thing\.zip.*SHA-1/);
  expect(await readdir(cache)).toEqual([]);
});
