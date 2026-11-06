import { access } from 'node:fs/promises';
import { exportAssets } from './export.ts';
import { absent } from './assets.ts';

const jarSeed = '/seed/client.jar';
const seeded = await access(jarSeed)
  .then(() => true)
  .catch((error: unknown) => {
    if (absent(error)) return false;
    throw error;
  });
const result = await exportAssets({
  dataDirectory: '/data',
  cacheRoot: '/icon-cache',
  publicationRoot: '/tmp/icon-publication',
  outputRoot: '/export',
  ...(seeded ? { jarSeed } : {}),
});
console.log(JSON.stringify(result));
