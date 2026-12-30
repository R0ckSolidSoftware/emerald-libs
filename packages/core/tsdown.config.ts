import { snapshotDefines } from '../../snapshot.config.ts';
import { defineConfig } from 'tsdown';

// Builds the published copy of `@r0cksolid/emerald-core`: ESM and declarations for its two public
// entries into `dist/`. TypeBox stays an import, since tsdown leaves `dependencies`
// external, so consumers share one copy of the schemas the public API exposes.
// Development and tests run on the sources instead.
export default defineConfig({
  define: snapshotDefines,
  entry: ['src/index.ts', 'src/loader.ts'],
  format: 'esm',
  platform: 'node',
  dts: true,
});
