import { prepared, snapshotDefines } from '../../snapshot.config.ts';
import { thirdPartyNotices } from '../../third-party-notices.config.ts';
import { defineConfig } from 'tsdown';

// Builds the published copy of `@r0cksolid/emerald-core`: ESM and declarations for its two public
// entries into `dist/`, with `prepared.json`, what the loader needs of the snapshot at once.
// The code inlines the `typebox` entry, which builds the schemas, since importing the
// installed copy's hundreds of files takes longer than everything else a load does. The
// validators still import `typebox/compile` from it, only for a snapshot that isn't the
// shipped one. The declarations import it too, so the schemas keep the types, and work with
// the functions, of a consumer's own copy. Development and tests run on the sources instead.
export default defineConfig({
  define: snapshotDefines,
  entry: ['src/index.ts', 'src/loader.ts'],
  format: 'esm',
  platform: 'node',
  dts: true,
  deps: {
    alwaysBundle: ['typebox'],
    onlyBundle: ['typebox'],
    dts: { neverBundle: ['typebox'] },
  },
  plugins: [
    thirdPartyNotices,
    {
      name: 'prepared-snapshot',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'prepared.json',
          source: prepared,
        });
      },
    },
  ],
});
