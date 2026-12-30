import { snapshotDefines } from '../../snapshot.config.ts';
import { thirdPartyNotices } from '../../third-party-notices.config.ts';
import { defineConfig } from 'tsdown';

// Builds the published copy of `@r0cksolid/emerald-core`: ESM and declarations for its two public
// entries into `dist/`.
// The code inlines the parts of TypeBox it uses, since importing the installed copy's
// hundreds of files takes longer than everything else a load does. The declarations still
// import it, so the schemas keep the types, and work with the functions, of a consumer's
// own copy. Development and tests run on the sources instead.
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
  plugins: [thirdPartyNotices],
});
