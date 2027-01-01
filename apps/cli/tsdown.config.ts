import { snapshotDefines } from '../../snapshot.config.ts';
import { thirdPartyNotices } from '../../third-party-notices.config.ts';
import { defineConfig } from 'tsdown';

// Builds the packed `emerald` command: an entry, `main.mjs`, and its chunks, which inline
// `@r0cksolid/emerald-core`, Zod and the terminal library, because loading their module files
// from `node_modules` dominates the command's startup. The interactive mode,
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
    // tsdown leaves dependencies out by default. The core is one only for its data files,
    // and Zod only because the core asks for it as a peer, so their code is inlined too.
    alwaysBundle: [/^@r0cksolid\/emerald-core(\/|$)/, 'zod'],
    // Fails the build if the output imports any package; Node built-ins stay allowed.
    onlyImport: [],
  },
  plugins: [thirdPartyNotices],
});
