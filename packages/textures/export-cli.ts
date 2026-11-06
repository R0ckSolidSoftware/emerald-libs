import { fileURLToPath } from 'node:url';
import { runAssets } from './host.ts';

// `pnpm textures [--out <public root>] [--jar <client jar>] [--check] [--record]`; see runAssets.
const root = fileURLToPath(new URL('../../', import.meta.url));
runAssets(process.argv.slice(2), root).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
