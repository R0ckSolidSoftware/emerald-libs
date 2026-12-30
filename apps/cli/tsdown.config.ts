import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { snapshotDefines } from '../../snapshot.config.ts';
import { defineConfig } from 'tsdown';
import type { TsdownPlugin } from 'tsdown';

/**
 * The directory of the installed package a bundled module comes from, or `undefined` for
 * the workspace's own sources. pnpm's store nests packages, so the last `node_modules`
 * segment names the package.
 */
function packageRootOf(moduleId: string): string | undefined {
  const parts = moduleId.split(/[\\/]/);
  const at = parts.lastIndexOf('node_modules');
  if (at === -1) {
    return undefined;
  }
  const width = parts[at + 1]?.startsWith('@') ? 2 : 1;
  return parts.slice(0, at + 1 + width).join('/');
}

type Manifest = { name: string; version: string; license?: string };

/**
 * Licence texts for bundled packages that ship none, copied from the upstream release they
 * were published from. A file is named `<name with / as +>@<version>.txt`, so a version bump
 * fails the build until its licence is copied again.
 */
const VENDORED_LICENCES = new URL('./licences/', import.meta.url);

/** One package's entry: its own licence file, else the vendored copy of its licence. */
function noticeOf(root: string): string {
  const { name, version, license }: Manifest = JSON.parse(
    readFileSync(join(root, 'package.json'), 'utf8'),
  );
  const licenceFile = readdirSync(root).find((file) =>
    /^licen[cs]e/i.test(file),
  );
  const vendored = new URL(
    `${name.replace('/', '+')}@${version}.txt`,
    VENDORED_LICENCES,
  );
  if (licenceFile === undefined && !existsSync(vendored)) {
    throw new Error(
      `${name}@${version} ships no licence file. Copy its licence into apps/cli/licences/.`,
    );
  }
  const body = readFileSync(
    licenceFile === undefined ? vendored : join(root, licenceFile),
    'utf8',
  ).trim();
  return `${name}@${version} (${license})\n\n${body}`;
}

/**
 * Writes `THIRD-PARTY-NOTICES.txt` beside the bundle, with the licence of every package
 * the bundle inlines. Their licences require the notice to travel with the code, and the
 * bundle's modules decide the list, so it can't drift from what ships.
 */
const thirdPartyNotices: TsdownPlugin = {
  name: 'third-party-notices',
  generateBundle(_options, bundle) {
    const roots = new Set(
      Object.values(bundle)
        .flatMap((file) => (file.type === 'chunk' ? file.moduleIds : []))
        .map(packageRootOf)
        .filter((root) => root !== undefined),
    );
    this.emitFile({
      type: 'asset',
      fileName: 'THIRD-PARTY-NOTICES.txt',
      source: [...roots]
        .sort()
        .map(noticeOf)
        .join(`\n\n${'-'.repeat(72)}\n\n`),
    });
  },
};

// Builds the packed `emerald` command: an entry, `main.mjs`, and its chunks, which inline
// `@r0cksolid/emerald-core`, TypeBox and the terminal library, because loading TypeBox's hundreds of
// module files from `node_modules` dominates the command's startup. The interactive mode,
// imported dynamically, becomes its own chunk. The installed `@r0cksolid/emerald-core` supplies only
// its `data/`, which the inlined loader finds by the package's name. pi-tui's optional
// native helper is left behind: the bundle can't locate it, so pi-tui falls back to plain
// key handling, which the interactive mode's keys rely on anyway.
export default defineConfig({
  define: snapshotDefines,
  entry: ['src/main.ts'],
  format: 'esm',
  platform: 'node',
  deps: {
    // tsdown inlines devDependencies by default; the core is a runtime dependency only
    // for its data files, so its code is inlined too.
    alwaysBundle: [/^@r0cksolid\/emerald-core(\/|$)/],
    // Fails the build if the output imports any package; Node built-ins stay allowed.
    onlyImport: [],
  },
  plugins: [thirdPartyNotices],
});
